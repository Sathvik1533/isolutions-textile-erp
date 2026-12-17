"""Session state. PostgreSQL (schema `auth`) is authoritative; Valkey is only a cache (D10).

Valkey key auth:sess:{sid} -> hash {uid, tid, cep, idle, throttle, last}; TTL = remaining idle time.
Valkey never grants access or updates durable activity.
"""
import hashlib
import time
import uuid
from dataclasses import dataclass

import psycopg
import redis

from .breaker import CircuitBreaker, CircuitOpen
from .config import settings

SCHEMA_SQL = """
create schema if not exists auth;
create table if not exists auth.device_session (
  sid uuid primary key,
  user_id uuid not null,
  tenant_id uuid not null,
  cep integer not null,
  device_label text not null default '',
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoke_reason text
);
create index if not exists device_session_active_user on auth.device_session (user_id) where revoked_at is null;
create table if not exists auth.refresh_token (
  token_hash bytea primary key,
  sid uuid not null references auth.device_session (sid),
  issued_at timestamptz not null default now(),
  used_at timestamptz
);
create table if not exists auth.pending_cache_invalidation (
  sid uuid primary key,
  created_at timestamptz not null default now()
);
create table if not exists auth.audit_event (
  id bigserial primary key,
  at timestamptz not null default now(),
  event text not null,
  user_id uuid,
  sid uuid,
  request_id text,
  detail text
);
"""

valkey_breaker = CircuitBreaker("valkey")
_valkey: redis.Redis | None = None


def valkey() -> redis.Redis:
    global _valkey
    if _valkey is None:
        _valkey = redis.Redis.from_url(settings.valkey_url, socket_timeout=0.2, socket_connect_timeout=0.2)
    return _valkey


def reset_valkey_client() -> None:
    global _valkey
    _valkey = None
    valkey_breaker.reset()


def vk(fn):
    """Run one Valkey operation behind the circuit breaker. Raises CircuitOpen or redis errors."""
    return valkey_breaker.call(fn, valkey())


def db() -> psycopg.Connection:
    return psycopg.connect(settings.db_dsn)


def key(sid) -> str:
    return f"auth:sess:{sid}"


def token_hash(raw: str) -> bytes:
    return hashlib.sha256(raw.encode()).digest()


def audit(conn, event: str, user_id=None, sid=None, request_id=None, detail=None) -> None:
    conn.execute(
        "insert into auth.audit_event (event, user_id, sid, request_id, detail) values (%s, %s, %s, %s, %s)",
        (event, user_id, sid, request_id, detail),
    )


def cache_put(sid, uid, tid, cep: int, ttl: int) -> None:
    """Best-effort mirror only. PostgreSQL decides even when this key exists."""
    if ttl <= 0:
        return
    def op(r):
        p = r.pipeline(transaction=True)
        p.hset(key(sid), mapping={"uid": str(uid), "tid": str(tid), "cep": cep, "idle": settings.idle_seconds,
                                  "throttle": settings.touch_throttle, "last": int(time.time())})
        p.expire(key(sid), ttl)
        p.execute()
    try:
        vk(op)
    except (CircuitOpen, redis.RedisError):
        pass


@dataclass
class SessionRow:
    sid: uuid.UUID
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    cep: int
    created_at: float
    last_activity_at: float
    revoked: bool


def load_session(conn, sid, lock: bool = False) -> SessionRow | None:
    sql = ("select sid, user_id, tenant_id, cep, extract(epoch from created_at), extract(epoch from last_activity_at),"
           " revoked_at is not null from auth.device_session where sid = %s")
    if lock:
        sql += " for update"
    row = conn.execute(sql, (sid,)).fetchone()
    if row is None:
        return None
    return SessionRow(row[0], row[1], row[2], row[3], float(row[4]), float(row[5]), row[6])


def revoke(conn, sid, reason: str, request_id=None) -> None:
    """Authoritative revoke in PostgreSQL first, then drop the cache key.
    If Valkey is unreachable, remember the key so it is deleted later (prevents session resurrection)."""
    updated = conn.execute(
        "update auth.device_session set revoked_at = now(), revoke_reason = %s where sid = %s and revoked_at is null"
        " returning user_id", (reason, sid)).fetchone()
    if updated:
        audit(conn, "session_revoked", updated[0], sid, request_id, reason)
    try:
        vk(lambda r: r.delete(key(sid)))
    except (CircuitOpen, redis.RedisError):
        conn.execute("insert into auth.pending_cache_invalidation (sid) values (%s) on conflict do nothing", (sid,))


def alive(conn, s: SessionRow, request_id=None) -> tuple[bool, str]:
    """Is the session usable right now? Never extends it. Returns (ok, reason)."""
    now = time.time()
    if s.revoked:
        return False, "revoked"
    if now - s.created_at >= settings.absolute_session:
        revoke(conn, s.sid, "absolute_lifetime", request_id)
        return False, "expired"
    remaining = settings.idle_seconds - (now - s.last_activity_at)
    if remaining <= 0:
        revoke(conn, s.sid, "idle", request_id)
        return False, "expired"
    return True, "postgres"


def replay_invalidations() -> int:
    """Delete cache keys of sessions revoked while Valkey was unreachable."""
    n = 0
    with db() as conn:
        for (sid,) in conn.execute("select sid from auth.pending_cache_invalidation").fetchall():
            try:
                vk(lambda r, session_id=sid: r.delete(key(session_id)))
            except (CircuitOpen, redis.RedisError):
                return n
            conn.execute("delete from auth.pending_cache_invalidation where sid = %s", (sid,))
            n += 1
    return n

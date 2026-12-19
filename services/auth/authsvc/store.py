"""Async session authority in PostgreSQL (`authsvc` schema) with best-effort Valkey mirror (D10)."""

from __future__ import annotations

import hashlib
import logging
import secrets
import time
import uuid
from dataclasses import dataclass
from typing import Any, cast

import redis.asyncio as aioredis
import redis.exceptions
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncConnection, AsyncEngine

from authsvc.breaker import CircuitBreaker, CircuitOpen
from authsvc.config import Config
from authsvc.problems import Problem

log = logging.getLogger("auth.store")


def valkey_session_key(sid: uuid.UUID | str) -> str:
    return f"auth:sess:{sid}"


def token_hash(raw: str) -> bytes:
    return hashlib.sha256(raw.encode("utf-8")).digest()


@dataclass(frozen=True)
class SessionRow:
    sid: uuid.UUID
    user_id: uuid.UUID
    tenant_id: uuid.UUID
    cep: int
    created_at: float
    last_activity_at: float
    db_now: float
    revoked: bool


class SessionStore:
    """Authoritative PostgreSQL session/refresh/audit store with best-effort Valkey mirror."""

    def __init__(
        self,
        *,
        engine: AsyncEngine,
        config: Config,
        valkey: aioredis.Redis | None = None,
        valkey_breaker: CircuitBreaker | None = None,
    ) -> None:
        self.engine = engine
        self.config = config
        self._valkey = valkey
        self._valkey_breaker = valkey_breaker or CircuitBreaker("valkey_session")

    def set_valkey(self, valkey: aioredis.Redis | None) -> None:
        self._valkey = valkey
        self._valkey_breaker.reset()

    async def _cache_put(self, sid: uuid.UUID, uid: uuid.UUID, tid: uuid.UUID, cep: int, ttl: int) -> bool:
        if self._valkey is None or ttl <= 0:
            return False
        vk = self._valkey
        k = valkey_session_key(sid)

        async def _op() -> None:
            async with vk.pipeline(transaction=True) as pipe:
                pipe.hset(
                    k,
                    mapping={
                        "uid": str(uid),
                        "tid": str(tid),
                        "cep": cep,
                        "idle": self.config.idle_timeout_seconds,
                        "throttle": self.config.touch_throttle_seconds,
                        "last": int(time.time()),
                    },
                )
                pipe.expire(k, ttl)
                await pipe.execute()

        try:
            await self._valkey_breaker.call_async(_op)
            return True
        except (CircuitOpen, redis.exceptions.RedisError, TimeoutError, OSError) as exc:
            log.warning("valkey session mirror write skipped", extra={"error": type(exc).__name__})
            return False

    async def _cache_delete(self, sid: uuid.UUID) -> None:
        if self._valkey is None:
            return
        vk = self._valkey
        k = valkey_session_key(sid)

        async def _op() -> None:
            await cast(Any, vk.delete(k))

        await self._valkey_breaker.call_async(_op)

    async def _replay_opportunistic(self) -> None:
        try:
            await self.replay_invalidations(limit=25)
        except Exception as exc:  # noqa: BLE001  opportunistic cleanup must never block requests
            log.debug("opportunistic cache invalidation replay skipped", extra={"error": type(exc).__name__})

    async def audit(
        self,
        conn: AsyncConnection,
        event: str,
        user_id: uuid.UUID | None = None,
        sid: uuid.UUID | None = None,
        request_id: str | None = None,
        detail: str | None = None,
    ) -> None:
        await conn.execute(
            text(
                "INSERT INTO authsvc.audit_event (event, user_id, sid, request_id, detail) "
                "VALUES (:event, :user_id, :sid, :request_id, :detail)"
            ),
            {
                "event": event,
                "user_id": user_id,
                "sid": sid,
                "request_id": request_id,
                "detail": detail,
            },
        )

    async def load_session(self, conn: AsyncConnection, sid: uuid.UUID, *, lock: bool = False) -> SessionRow | None:
        sql = (
            "SELECT sid, user_id, tenant_id, cep, "
            "extract(epoch from created_at), extract(epoch from last_activity_at), "
            "extract(epoch from clock_timestamp()), revoked_at IS NOT NULL "
            "FROM authsvc.device_session WHERE sid = :sid"
        )
        if lock:
            sql += " FOR UPDATE"
        row = (await conn.execute(text(sql), {"sid": sid})).fetchone()
        if row is None:
            return None
        return SessionRow(
            sid=row[0],
            user_id=row[1],
            tenant_id=row[2],
            cep=int(row[3]),
            created_at=float(row[4]),
            last_activity_at=float(row[5]),
            db_now=float(row[6]),
            revoked=bool(row[7]),
        )

    async def revoke_session(
        self,
        conn: AsyncConnection,
        sid: uuid.UUID,
        reason: str,
        request_id: str | None = None,
    ) -> bool:
        updated = (
            await conn.execute(
                text(
                    "UPDATE authsvc.device_session "
                    "SET revoked_at = clock_timestamp(), revoke_reason = :reason "
                    "WHERE sid = :sid AND revoked_at IS NULL "
                    "RETURNING user_id"
                ),
                {"reason": reason, "sid": sid},
            )
        ).fetchone()
        if updated is not None:
            await self.audit(conn, "session_revoked", updated[0], sid, request_id, reason)
        if self._valkey is not None:
            try:
                await self._cache_delete(sid)
            except (CircuitOpen, redis.exceptions.RedisError, TimeoutError, OSError):
                await conn.execute(
                    text("INSERT INTO authsvc.pending_cache_invalidation (sid) VALUES (:sid) ON CONFLICT DO NOTHING"),
                    {"sid": sid},
                )
        return updated is not None

    async def check_alive(
        self,
        conn: AsyncConnection,
        session: SessionRow,
        request_id: str | None = None,
    ) -> tuple[bool, str]:
        if session.revoked:
            return False, "revoked"
        if (session.db_now - session.created_at) >= self.config.absolute_lifetime_seconds:
            await self.revoke_session(conn, session.sid, "absolute_lifetime", request_id)
            return False, "expired"
        if (session.db_now - session.last_activity_at) >= self.config.idle_timeout_seconds:
            await self.revoke_session(conn, session.sid, "idle", request_id)
            return False, "expired"
        return True, "postgres"

    async def create_session(
        self,
        *,
        user_id: uuid.UUID,
        tenant_id: uuid.UUID,
        cep: int,
        device_label: str,
        request_id: str,
    ) -> tuple[uuid.UUID, str]:
        sid = uuid.uuid4()
        refresh_raw = secrets.token_urlsafe(32)
        h = token_hash(refresh_raw)
        async with self.engine.begin() as conn:
            await conn.execute(
                text(
                    "INSERT INTO authsvc.device_session (sid, user_id, tenant_id, cep, device_label) "
                    "VALUES (:sid, :uid, :tid, :cep, :label)"
                ),
                {"sid": sid, "uid": user_id, "tid": tenant_id, "cep": cep, "label": device_label},
            )
            await conn.execute(
                text("INSERT INTO authsvc.refresh_token (token_hash, sid) VALUES (:h, :sid)"),
                {"h": h, "sid": sid},
            )
            await self.audit(conn, "login", user_id, sid, request_id)
        if await self._cache_put(sid, user_id, tenant_id, cep, self.config.idle_timeout_seconds):
            await self._replay_opportunistic()
        return sid, refresh_raw

    async def lookup_refresh_token(self, raw_refresh: str) -> tuple[SessionRow | None, bool]:
        """Look up session and whether the refresh token was already marked used (without locking)."""
        h = token_hash(raw_refresh)
        async with self.engine.connect() as conn:
            row = (
                await conn.execute(
                    text("SELECT sid, used_at FROM authsvc.refresh_token WHERE token_hash = :h"),
                    {"h": h},
                )
            ).fetchone()
            if row is None:
                return None, False
            session = await self.load_session(conn, row[0])
            return session, row[1] is not None

    async def rotate_refresh_token(
        self,
        *,
        sid: uuid.UUID,
        raw_refresh: str,
        user_active: bool,
        live_cep: int | None,
        request_id: str,
    ) -> tuple[SessionRow, str]:
        """Lock device_session, verify durable lifetime, consume single-use token, and issue successor.

        Commits revocation & audit BEFORE raising Problem(401) on replay/expiry/identity mismatch.
        """
        h = token_hash(raw_refresh)
        successor = secrets.token_urlsafe(32)
        successor_hash = token_hash(successor)
        pending_error: Problem | None = None
        locked_session: SessionRow | None = None

        async with self.engine.begin() as conn:
            locked_session = await self.load_session(conn, sid, lock=True)
            if locked_session is None:
                pending_error = Problem(401, "AUTH_SESSION_ENDED")
            else:
                ok, reason = await self.check_alive(conn, locked_session, request_id)
                if not ok:
                    pending_error = Problem(
                        401, "AUTH_SESSION_EXPIRED" if reason == "expired" else "AUTH_SESSION_ENDED"
                    )
                else:
                    consumed = await conn.execute(
                        text(
                            "UPDATE authsvc.refresh_token SET used_at = clock_timestamp() "
                            "WHERE token_hash = :h AND used_at IS NULL"
                        ),
                        {"h": h},
                    )
                    if consumed.rowcount == 0:
                        await self.revoke_session(conn, locked_session.sid, "refresh_reuse", request_id)
                        await self.audit(
                            conn, "refresh_reuse_detected", locked_session.user_id, locked_session.sid, request_id
                        )
                        pending_error = Problem(401, "AUTH_SESSION_ENDED")
                    elif not user_active or live_cep != locked_session.cep:
                        await self.revoke_session(conn, locked_session.sid, "identity_changed", request_id)
                        pending_error = Problem(401, "AUTH_SESSION_ENDED")
                    else:
                        await conn.execute(
                            text("INSERT INTO authsvc.refresh_token (token_hash, sid) VALUES (:h, :sid)"),
                            {"h": successor_hash, "sid": locked_session.sid},
                        )

        if pending_error is not None:
            raise pending_error
        if locked_session is None:
            raise Problem(401, "AUTH_SESSION_ENDED")
        return locked_session, successor

    async def logout(self, raw_refresh: str, request_id: str) -> None:
        session, _ = await self.lookup_refresh_token(raw_refresh)
        if session is not None:
            async with self.engine.begin() as conn:
                await self.revoke_session(conn, session.sid, "logout", request_id)

    async def logout_all(self, raw_refresh: str, request_id: str) -> int:
        session, _ = await self.lookup_refresh_token(raw_refresh)
        if session is None or session.revoked:
            raise Problem(401, "AUTH_SESSION_ENDED")
        return await self.revoke_all_sessions(session.user_id, "logout_all", request_id)

    async def revoke_all_sessions(self, user_id: uuid.UUID, reason: str, request_id: str) -> int:
        async with self.engine.begin() as conn:
            rows = (
                await conn.execute(
                    text(
                        "SELECT sid FROM authsvc.device_session WHERE user_id = :uid AND revoked_at IS NULL FOR UPDATE"
                    ),
                    {"uid": user_id},
                )
            ).fetchall()
            for (sid,) in rows:
                await self.revoke_session(conn, sid, reason, request_id)
            return len(rows)

    async def introspect(
        self,
        *,
        sid: uuid.UUID,
        uid: uuid.UUID,
        tid: uuid.UUID,
        cep: int,
        touch: bool,
        request_id: str,
    ) -> dict[str, Any]:
        touched_session: SessionRow | None = None
        result: dict[str, Any] = {"active": False}

        async with self.engine.begin() as conn:
            s = await self.load_session(conn, sid, lock=touch)
            if s is None or (s.user_id, s.tenant_id, s.cep) != (uid, tid, cep):
                return {"active": False}
            ok, _ = await self.check_alive(conn, s, request_id)
            if ok:
                if touch and (s.db_now - s.last_activity_at) >= self.config.touch_throttle_seconds:
                    await conn.execute(
                        text("UPDATE authsvc.device_session SET last_activity_at = clock_timestamp() WHERE sid = :sid"),
                        {"sid": s.sid},
                    )
                    touched_session = s
                result = {"active": True, "uid": str(s.user_id), "tid": str(s.tenant_id), "cep": s.cep}

        if touched_session is not None and await self._cache_put(
            touched_session.sid,
            touched_session.user_id,
            touched_session.tenant_id,
            touched_session.cep,
            self.config.idle_timeout_seconds,
        ):
            await self._replay_opportunistic()
        return result

    async def replay_invalidations(self, *, limit: int = 100) -> int:
        """Delete Valkey cache keys for sessions revoked during a Valkey outage."""
        if self._valkey is None:
            return 0
        replayed = 0
        async with self.engine.begin() as conn:
            rows = (
                await conn.execute(
                    text("SELECT sid FROM authsvc.pending_cache_invalidation ORDER BY created_at ASC LIMIT :limit"),
                    {"limit": limit},
                )
            ).fetchall()
            for (sid,) in rows:
                try:
                    await self._cache_delete(sid)
                except (CircuitOpen, redis.exceptions.RedisError, TimeoutError, OSError):
                    break
                await conn.execute(
                    text("DELETE FROM authsvc.pending_cache_invalidation WHERE sid = :sid"),
                    {"sid": sid},
                )
                replayed += 1
        return replayed

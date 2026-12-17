"""FastAPI auth service: the only JWT issuer and owner of the token/session lifecycle (ADR-37)."""
import hmac
import secrets
import threading
import time
import uuid

import psycopg
import redis
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel, Field

from . import clients, store
from .breaker import CircuitOpen
from .config import settings
from .keys import keyring
from .problems import Problem, problem_response

app = FastAPI(title="auth-contract-spike")


# ---------- request ID + error contract ----------
@app.middleware("http")
async def request_id_middleware(request: Request, call_next):
    incoming = request.headers.get("X-Request-ID", "")
    request.state.request_id = incoming if 8 <= len(incoming) <= 64 and incoming.isalnum() else uuid.uuid4().hex
    try:
        response = await call_next(request)
    except psycopg.OperationalError:
        return problem_response(request.state.request_id, 503, "AUTH_UNAVAILABLE")
    except Exception:  # genuine fault: sanitized 500, details only in server logs
        return problem_response(request.state.request_id, 500, "INTERNAL_ERROR")
    response.headers["X-Request-ID"] = request.state.request_id
    return response


@app.exception_handler(Problem)
async def on_problem(request: Request, exc: Problem):
    return problem_response(request.state.request_id, exc.status, exc.code, exc.retry_after)


@app.exception_handler(RequestValidationError)
async def on_invalid(request: Request, exc: RequestValidationError):
    return problem_response(request.state.request_id, 400, "VALIDATION_ERROR")


# ---------- rate limiting (Valkey, with a bounded in-process fallback when Valkey is down) ----------
_fallback_hits: dict[str, list[float]] = {}
_fallback_lock = threading.Lock()


def check_login_rate(username: str, ip: str) -> None:
    k = f"auth:rl:login:{username.lower()}:{ip}"
    try:
        def op(r):
            p = r.pipeline(transaction=True)
            p.incr(k)
            p.expire(k, settings.login_window, nx=True)
            p.ttl(k)
            return p.execute()
        count, _, ttl = store.vk(op)
    except (CircuitOpen, redis.RedisError):
        now = time.monotonic()
        with _fallback_lock:
            if len(_fallback_hits) > 10_000:
                _fallback_hits.clear()
            hits = [t for t in _fallback_hits.get(k, []) if now - t < settings.login_window] + [now]
            _fallback_hits[k] = hits
        count, ttl = len(hits), settings.login_window
    if count > settings.login_limit:
        raise Problem(429, "AUTH_RATE_LIMITED", retry_after=max(int(ttl), 1))


# ---------- token issuing ----------
def issue_access(user_id, tenant_id, sid, cep: int, pep: int) -> str:
    now = int(time.time())
    return keyring.sign({
        "iss": settings.issuer, "aud": settings.core_audience, "sub": str(user_id), "tid": str(tenant_id),
        "sid": str(sid), "cep": cep, "pep": pep, "iat": now, "nbf": now, "exp": now + settings.access_ttl,
        "jti": uuid.uuid4().hex,
    })


def token_pair(access: str, refresh: str) -> dict:
    return {"access": access, "refresh": refresh, "token_type": "Bearer", "expires_in": settings.access_ttl}


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=150)
    password: str = Field(min_length=1, max_length=256)
    device_label: str = Field(default="", max_length=100)


class RefreshIn(BaseModel):
    refresh: str = Field(min_length=20, max_length=200)


@app.post("/api/v1/auth/login")
def login(body: LoginIn, request: Request):
    rid = request.state.request_id
    check_login_rate(body.username, request.client.host if request.client else "unknown")
    try:
        erp = clients.verifier.verify(body.username, body.password)
    except clients.VerifierUnavailable:
        raise Problem(503, "AUTH_VERIFIER_UNAVAILABLE")
    if erp is None:
        raise Problem(401, "AUTH_INVALID_CREDENTIALS")
    identity = clients.resolve_identity(erp["erp_user_ref"], erp["site"], rid)
    if identity is None:  # unknown, inactive, deleted or no membership: same answer as a wrong password
        raise Problem(401, "AUTH_INVALID_CREDENTIALS")
    sid, refresh = uuid.uuid4(), secrets.token_urlsafe(32)
    with store.db() as conn:
        conn.execute("insert into auth.device_session (sid, user_id, tenant_id, cep, device_label)"
                     " values (%s, %s, %s, %s, %s)",
                     (sid, identity["user_id"], identity["tenant_id"], identity["cep"], body.device_label))
        conn.execute("insert into auth.refresh_token (token_hash, sid) values (%s, %s)", (store.token_hash(refresh), sid))
        store.audit(conn, "login", identity["user_id"], sid, rid)
    store.cache_put(sid, identity["user_id"], identity["tenant_id"], identity["cep"], settings.idle_seconds)
    access = issue_access(identity["user_id"], identity["tenant_id"], sid, identity["cep"], identity["pep"])
    return token_pair(access, refresh)


@app.post("/api/v1/auth/refresh")
def refresh(body: RefreshIn, request: Request):
    """Strict single-use rotation. Refresh is not user activity: never extends idle."""
    rid = request.state.request_id
    h = store.token_hash(body.refresh)
    with store.db() as conn:
        row = conn.execute("select sid, used_at from auth.refresh_token where token_hash = %s", (h,)).fetchone()
        session = store.load_session(conn, row[0]) if row else None
    if session is None or session.revoked:
        raise Problem(401, "AUTH_SESSION_ENDED")
    # Known replays must still revoke if the identity service is offline. Never hold locks across HTTP.
    state = clients.identity_state(session.user_id, session.tenant_id, rid) if row[1] is None else None
    with store.db() as conn:
        session = store.load_session(conn, session.sid, lock=True)
        if session is None:
            raise Problem(401, "AUTH_SESSION_ENDED")
        ok, reason = store.alive(conn, session, rid)
        if not ok:
            conn.commit()
            raise Problem(401, "AUTH_SESSION_EXPIRED" if reason == "expired" else "AUTH_SESSION_ENDED")
        # Serialize on the device session, then consume once. A racing caller sees zero updated rows.
        consumed = conn.execute("update auth.refresh_token set used_at = now()"
                                " where token_hash = %s and used_at is null", (h,))
        if not consumed.rowcount:
            store.revoke(conn, session.sid, "refresh_reuse", rid)
            store.audit(conn, "refresh_reuse_detected", session.user_id, session.sid, rid)
            conn.commit()  # persist revocation and audit before returning the error
            raise Problem(401, "AUTH_SESSION_ENDED")
        if not state or not state.get("active") or state.get("cep") != session.cep:
            store.revoke(conn, session.sid, "identity_changed", rid)
            conn.commit()
            raise Problem(401, "AUTH_SESSION_ENDED")
        successor = secrets.token_urlsafe(32)
        conn.execute("insert into auth.refresh_token (token_hash, sid) values (%s, %s)",
                     (store.token_hash(successor), session.sid))
    access = issue_access(session.user_id, session.tenant_id, session.sid, session.cep, state["pep"])
    return token_pair(access, successor)


def _session_for_refresh(raw: str):
    with store.db() as conn:
        row = conn.execute("select sid from auth.refresh_token where token_hash = %s", (store.token_hash(raw),)).fetchone()
        return store.load_session(conn, row[0]) if row else None


@app.post("/api/v1/auth/logout", status_code=204)
def logout(body: RefreshIn, request: Request):
    """Current device only."""
    session = _session_for_refresh(body.refresh)
    if session is not None:
        with store.db() as conn:
            store.revoke(conn, session.sid, "logout", request.state.request_id)


@app.post("/api/v1/auth/logout-all", status_code=204)
def logout_all(body: RefreshIn, request: Request):
    session = _session_for_refresh(body.refresh)
    if session is None or session.revoked:
        raise Problem(401, "AUTH_SESSION_ENDED")
    revoke_all_sessions(session.user_id, "logout_all", request.state.request_id)


def revoke_all_sessions(user_id, reason: str, request_id: str) -> int:
    with store.db() as conn:
        sids = [r[0] for r in conn.execute("select sid from auth.device_session where user_id = %s"
                                           " and revoked_at is null", (user_id,)).fetchall()]
        for sid in sids:
            store.revoke(conn, sid, reason, request_id)
    return len(sids)


# ---------- internal contract (service credential required except the public JWKS) ----------
def require_service(request: Request) -> None:
    given = request.headers.get("X-Service-Token", "")
    if not settings.service_token or not hmac.compare_digest(given.encode(), settings.service_token.encode()):
        raise Problem(401, "SERVICE_UNAUTHORIZED")


@app.get("/internal/v1/jwks")
def jwks():
    return keyring.jwks()  # public keys only


class IntrospectIn(BaseModel):
    sid: uuid.UUID
    uid: uuid.UUID
    tid: uuid.UUID
    cep: int
    touch: bool = False


@app.post("/internal/v1/sessions/introspect")
def introspect(body: IntrospectIn, request: Request):
    """Check the durable session on every protected request. Never authorize from cache."""
    require_service(request)
    with store.db() as conn:
        s = store.load_session(conn, body.sid, lock=body.touch)
        if s is None or (s.user_id, s.tenant_id, s.cep) != (body.uid, body.tid, body.cep):
            return {"active": False}
        ok, _ = store.alive(conn, s, request.state.request_id)
        if ok and body.touch and time.time() - s.last_activity_at >= settings.touch_throttle:
            conn.execute("update auth.device_session set last_activity_at = clock_timestamp() where sid = %s", (s.sid,))
            store.cache_put(s.sid, s.user_id, s.tenant_id, s.cep, settings.idle_seconds)
        return {"active": ok, "uid": str(s.user_id), "tid": str(s.tenant_id), "cep": s.cep} if ok else {"active": False}


class RevokeAllIn(BaseModel):
    reason: str = Field(max_length=50)
    event_id: str = Field(max_length=100)


@app.post("/internal/v1/users/{user_id}/revoke-all")
def internal_revoke_all(user_id: uuid.UUID, body: RevokeAllIn, request: Request):
    require_service(request)  # idempotent: revoking already-revoked sessions is a no-op
    return {"revoked": revoke_all_sessions(user_id, body.reason, request.state.request_id)}

"""Test-only fake Auth service HTTP transport and Ed25519 keyring for core verifier tests.

Lives strictly inside services/core/tests/ so services/core/core/ never imports signing primitives or authsvc.
"""

from __future__ import annotations

import base64
import json
import secrets
import time
import uuid
from dataclasses import dataclass, field
from typing import Any

import httpx
import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class TestKeyRing:
    """Test-only Ed25519 key ring supporting planned and emergency rotation."""

    def __init__(self) -> None:
        self._private: dict[str, Ed25519PrivateKey] = {}
        self._public: dict[str, dict[str, Any]] = {}
        self.active_kid: str = ""
        self.rotate("test-kid-1")

    def publish(self, kid: str | None = None) -> str:
        kid = kid or f"test-kid-{len(self._private) + 1}-{secrets.token_hex(3)}"
        priv = Ed25519PrivateKey.generate()
        raw_pub = priv.public_key().public_bytes_raw()
        self._private[kid] = priv
        self._public[kid] = {
            "kty": "OKP",
            "crv": "Ed25519",
            "use": "sig",
            "alg": "EdDSA",
            "kid": kid,
            "x": b64u(raw_pub),
        }
        return kid

    def activate(self, kid: str) -> None:
        if kid not in self._private:
            raise KeyError(kid)
        self.active_kid = kid

    def rotate(self, kid: str | None = None) -> str:
        new_kid = self.publish(kid)
        self.activate(new_kid)
        return new_kid

    def retire(self, kid: str) -> None:
        if kid == self.active_kid:
            raise ValueError("cannot retire active_kid")
        self._private.pop(kid, None)
        self._public.pop(kid, None)

    def jwks(self) -> dict[str, Any]:
        return {"keys": list(self._public.values())}

    def sign(self, claims: dict[str, Any], kid: str | None = None, *, typ: str = "at+jwt") -> str:
        use_kid = kid or self.active_kid
        return jwt.encode(
            claims,
            self._private[use_kid],
            algorithm="EdDSA",
            headers={"kid": use_kid, "typ": typ},
        )


@dataclass
class SessionRecord:
    sid: str
    uid: str
    tid: str
    cep: int
    created_at: float
    last_activity_at: float
    revoked_at: float | None = None
    revoke_reason: str | None = None


@dataclass
class FakeAuthServer:
    """In-memory mock of services/auth internal endpoints for testing core's verifier and outbox."""

    service_token: str
    keyring: TestKeyRing = field(default_factory=TestKeyRing)
    sessions: dict[str, SessionRecord] = field(default_factory=dict)
    revocations: list[dict[str, Any]] = field(default_factory=list)
    recorded_headers: list[dict[str, str]] = field(default_factory=list)
    recorded_introspect_payloads: list[dict[str, Any]] = field(default_factory=list)
    idle_seconds: float = 900.0
    absolute_seconds: float = 43200.0
    touch_throttle: float = 60.0
    jwks_override: dict[str, Any] | None = None
    jwks_down: bool = False
    introspect_down: bool = False
    revoke_down: bool = False
    introspect_response_override: tuple[int, Any] | None = None
    force_status: int | None = None

    def create_session(
        self, uid: str, tid: str, cep: int = 1, pep: int = 1, *, kid: str | None = None
    ) -> dict[str, Any]:
        now = time.time()
        sid = str(uuid.uuid4())
        self.sessions[sid] = SessionRecord(
            sid=sid,
            uid=uid,
            tid=tid,
            cep=cep,
            created_at=now,
            last_activity_at=now,
        )
        claims = {
            "iss": "isolutions-auth",
            "aud": "isolutions-core",
            "sub": uid,
            "tid": tid,
            "sid": sid,
            "cep": cep,
            "pep": pep,
            "iat": int(now),
            "nbf": int(now),
            "exp": int(now) + 300,
            "jti": uuid.uuid4().hex,
        }
        return {"access": self.keyring.sign(claims, kid=kid), "sid": sid, "claims": claims}

    def mint_token(self, uid: str, default_tid: str, *, kid: str | None = None, **overrides: Any) -> str:
        now = int(time.time())
        claims: dict[str, Any] = {
            "iss": "isolutions-auth",
            "aud": "isolutions-core",
            "sub": uid,
            "tid": default_tid,
            "sid": str(uuid.uuid4()),
            "cep": 1,
            "pep": 1,
            "iat": now,
            "nbf": now,
            "exp": now + 300,
            "jti": uuid.uuid4().hex,
        }
        claims.update(overrides)
        cleaned = {k: v for k, v in claims.items() if v is not None}
        return self.keyring.sign(cleaned, kid=kid)

    def handle_request(self, request: httpx.Request) -> httpx.Response:
        self.recorded_headers.append(dict(request.headers))
        rid = request.headers.get("X-Request-ID", uuid.uuid4().hex)
        path = request.url.path

        if self.force_status is not None:
            return httpx.Response(self.force_status, json={"error": "forced"}, headers={"X-Request-ID": rid})

        if path == "/internal/v1/jwks" and request.method == "GET":
            if self.jwks_down:
                raise httpx.ConnectError("jwks offline", request=request)
            payload = self.jwks_override if self.jwks_override is not None else self.keyring.jwks()
            return httpx.Response(200, json=payload, headers={"Cache-Control": "no-store", "X-Request-ID": rid})

        token = request.headers.get("X-Service-Token", "")
        if token != self.service_token:
            return httpx.Response(401, json={"code": "SERVICE_UNAUTHORIZED"}, headers={"X-Request-ID": rid})

        if path == "/internal/v1/sessions/introspect" and request.method == "POST":
            if self.introspect_down:
                raise httpx.ConnectError("introspect offline", request=request)
            if self.introspect_response_override is not None:
                status, body = self.introspect_response_override
                if isinstance(body, str):
                    return httpx.Response(status, text=body, headers={"X-Request-ID": rid})
                return httpx.Response(status, json=body, headers={"X-Request-ID": rid})
            data = json.loads(request.content.decode("utf-8"))
            self.recorded_introspect_payloads.append(data)
            sess = self.sessions.get(str(data.get("sid")))
            now = time.time()
            if (
                sess is None
                or sess.revoked_at is not None
                or sess.uid != data.get("uid")
                or sess.tid != data.get("tid")
                or sess.cep != data.get("cep")
                or now - sess.created_at >= self.absolute_seconds
                or now - sess.last_activity_at >= self.idle_seconds
            ):
                return httpx.Response(200, json={"active": False}, headers={"X-Request-ID": rid})
            if data.get("touch") and now - sess.last_activity_at >= self.touch_throttle:
                sess.last_activity_at = now
            return httpx.Response(
                200,
                json={"active": True, "uid": sess.uid, "tid": sess.tid, "cep": sess.cep},
                headers={"X-Request-ID": rid},
            )

        if path.startswith("/internal/v1/users/") and path.endswith("/revoke-all") and request.method == "POST":
            if self.revoke_down:
                raise httpx.ConnectError("revoke offline", request=request)
            user_id = path.split("/")[4]
            data = json.loads(request.content.decode("utf-8"))
            revoked = 0
            now = time.time()
            for sess in self.sessions.values():
                if sess.uid == user_id and sess.revoked_at is None:
                    sess.revoked_at = now
                    sess.revoke_reason = data.get("reason", "revoked")
                    revoked += 1
            self.revocations.append({"user_id": user_id, **data})
            return httpx.Response(200, json={"revoked": revoked}, headers={"X-Request-ID": rid})

        return httpx.Response(404, json={"code": "NOT_FOUND"}, headers={"X-Request-ID": rid})

    def client(self) -> httpx.Client:
        return httpx.Client(transport=httpx.MockTransport(self.handle_request), base_url="http://auth")

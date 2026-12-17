"""Cross-service JWT validation: the auth service signs, Django verifies with public keys only."""
import base64
import hashlib
import hmac
import json
import time

import httpx
import jwt
import pytest
from authsvc.keys import keyring
from coresvc.identity import runtime
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from .conftest import problem


def test_login_then_django_accepts_token(env):
    t = env.tokens()
    r = env.api(t["access"])
    assert r.status_code == 200
    assert r.json() == {"tenant_id": str(env.ta.pk), "reports": ["Stock A"]}
    assert r.headers["X-Permission-Epoch"] == "1" and r.headers["X-Request-ID"]


def test_access_token_shape(env):
    t = env.tokens()
    header = jwt.get_unverified_header(t["access"])
    claims = jwt.decode(t["access"], options={"verify_signature": False})
    assert header["alg"] == "EdDSA" and header["typ"] == "at+jwt" and header["kid"]
    assert set(claims) == {"iss", "aud", "sub", "tid", "sid", "cep", "pep", "iat", "nbf", "exp", "jti"}
    assert claims["aud"] == "isolutions-core" and claims["exp"] - claims["iat"] == 300  # D11: five minutes
    assert "." not in t["refresh"] and len(t["refresh"]) >= 40  # refresh is opaque, not a JWT


def test_jwks_exposes_public_keys_only(env):
    keys = env.auth.get("/internal/v1/jwks").json()["keys"]
    assert keys and all("d" not in k and k["alg"] == "EdDSA" and k["kty"] == "OKP" for k in keys)


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unsigned(header: dict, claims: dict, signature: bytes = b"") -> str:
    return ".".join([_b64(json.dumps(header).encode()), _b64(json.dumps(claims).encode()), _b64(signature)])


@pytest.mark.parametrize("case", ["wrong_iss", "wrong_aud", "aud_list", "expired", "not_yet_valid", "no_sid",
                                  "no_cep", "no_tid", "bad_sub", "cep_string", "alg_none", "hs256_confusion",
                                  "tampered", "unknown_kid", "garbage", "refresh_as_bearer", "wrong_typ"])
def test_django_rejects_bad_tokens(env, case):
    t = env.tokens()
    now = int(time.time())
    good_claims = jwt.decode(t["access"], options={"verify_signature": False})
    kid = jwt.get_unverified_header(t["access"])["kid"]
    tokens = {
        "wrong_iss": lambda: env.mint(iss="someone-else"),
        "wrong_aud": lambda: env.mint(aud="isolutions-ai"),
        "aud_list": lambda: env.mint(aud=["isolutions-core", "isolutions-ai"]),
        "expired": lambda: env.mint(iat=now - 400, nbf=now - 400, exp=now - 60),
        "not_yet_valid": lambda: env.mint(nbf=now + 120),
        "no_sid": lambda: env.mint(sid=None),
        "no_cep": lambda: env.mint(cep=None),
        "no_tid": lambda: env.mint(tid=None),
        "bad_sub": lambda: env.mint(sub="not-a-uuid"),
        "cep_string": lambda: env.mint(cep="1"),
        "alg_none": lambda: _unsigned({"alg": "none", "typ": "at+jwt", "kid": kid}, good_claims),
        # classic attack: sign with HMAC using the PUBLIC key as the shared secret
        "hs256_confusion": lambda: (lambda pub, h: h + "." + _b64(hmac.new(pub, h.encode(), hashlib.sha256).digest()))(
            json.dumps(keyring.jwks()["keys"][0]).encode(),
            _b64(json.dumps({"alg": "HS256", "typ": "at+jwt", "kid": kid}).encode()) + "." +
            _b64(json.dumps(good_claims).encode())),
        "tampered": lambda: (lambda p: p[0] + "." + _b64(json.dumps({**good_claims, "tid": str(env.tb.pk)}).encode())
                             + "." + p[2])(t["access"].split(".")),
        "unknown_kid": lambda: jwt.encode(good_claims, Ed25519PrivateKey.generate(), algorithm="EdDSA",
                                          headers={"kid": "nope", "typ": "at+jwt"}),
        "garbage": lambda: "not-a-token",
        "refresh_as_bearer": lambda: t["refresh"],
        # same key, different token type (e.g. a future ID token) must not work as an access token
        "wrong_typ": lambda: jwt.encode(good_claims, keyring._private[keyring.active_kid], algorithm="EdDSA",
                                        headers={"kid": kid, "typ": "JWT"}),
    }
    problem(env.api(tokens[case]()), 401, "AUTH_TOKEN_INVALID")


def test_missing_or_wrong_scheme(env):
    problem(env.core.get("/api/v1/reports/"), 401, "AUTH_REQUIRED")
    problem(env.core.get("/api/v1/reports/", headers={"Authorization": "Basic abc"}), 401, "AUTH_TOKEN_INVALID")


def test_planned_key_rotation_keeps_users_signed_in(env, settings):
    old = env.tokens()
    assert env.api(old["access"]).status_code == 200
    new_kid = keyring.publish()                  # 1. publish only
    runtime.jwks.clear()                          # 2. verifiers refresh after JWKS_TTL (simulated)
    keyring.activate(new_kid)                     # 3. start signing with the new key
    fresh = env.tokens()
    assert jwt.get_unverified_header(fresh["access"])["kid"] == new_kid
    assert env.api(fresh["access"]).status_code == 200
    assert env.api(old["access"]).status_code == 200   # old key still published
    old_kid = jwt.get_unverified_header(old["access"])["kid"]
    keyring.retire(old_kid)                       # 4. retire after old tokens expired
    runtime.jwks.clear()
    problem(env.api(old["access"]), 401, "AUTH_TOKEN_INVALID")
    assert env.api(fresh["access"]).status_code == 200


def test_emergency_key_removal_and_refresh_recovers(env):
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200
    leaked = jwt.get_unverified_header(t["access"])["kid"]
    keyring.rotate()
    keyring.retire(leaked)
    runtime.jwks.fetched_at -= 60  # simulate expiry without clearing the cached key
    problem(env.api(t["access"]), 401, "AUTH_TOKEN_INVALID")
    again = env.refresh(t["refresh"])  # opaque refresh token is unaffected by the signing-key leak
    assert again.status_code == 200 and env.api(again.json()["access"]).status_code == 200


def test_unknown_kid_does_not_cause_jwks_fetch_storm(env):
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200
    first_attempt = runtime.jwks.last_attempt
    for _ in range(5):
        env.api(jwt.encode({"a": 1}, keyring._private[keyring.active_kid], algorithm="EdDSA",
                           headers={"kid": "random-kid", "typ": "at+jwt"}))
    assert runtime.jwks.last_attempt == first_attempt  # no refetch within JWKS_MIN_REFETCH


def test_expired_keys_cannot_be_used_on_jwks_outage(env, monkeypatch):
    t = env.tokens()
    assert env.api(t["access"]).status_code == 200
    runtime.jwks.fetched_at -= 60
    original = runtime.auth_http.request

    def fail_jwks(method, path, **kwargs):
        if path.endswith("/jwks"):
            raise httpx.ConnectError("offline")
        return original(method, path, **kwargs)

    monkeypatch.setattr(runtime.auth_http, "request", fail_jwks)
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")


@pytest.mark.parametrize("change", [{"crv": "Ed448"}, {"alg": "HS256"}, {"use": "enc"}, {"d": "private"}])
def test_bad_jwks_fails_closed(env, monkeypatch, change):
    t = env.tokens()
    key = next(k for k in keyring.jwks()["keys"] if k["kid"] == keyring.active_kid)
    monkeypatch.setattr(keyring, "jwks", lambda: {"keys": [{**key, **change}]})
    problem(env.api(t["access"]), 503, "AUTH_UNAVAILABLE")


def test_access_lifetime_hard_limit(env):
    now = int(time.time())
    problem(env.api(env.mint(exp=now + 301, iat=now)), 401, "AUTH_TOKEN_INVALID")
    problem(env.api(env.mint(exp=now, iat=now - 300, nbf=now - 300)), 401, "AUTH_TOKEN_INVALID")

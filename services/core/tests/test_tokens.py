"""Cross-service JWT validation: Django verifies EdDSA tokens with public JWKS keys only."""

from __future__ import annotations

import hashlib
import hmac
import json
import time
from typing import Any

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from tests.auth_harness import b64u
from tests.conftest import problem


def _unsigned(header: dict[str, Any], claims: dict[str, Any], signature: bytes = b"") -> str:
    return ".".join([b64u(json.dumps(header).encode()), b64u(json.dumps(claims).encode()), b64u(signature)])


def _hs256_confused(jwks_payload: dict[str, Any], claims: dict[str, Any], kid: str) -> str:
    pub_bytes = json.dumps(jwks_payload["keys"][0]).encode("utf-8")
    header_b64 = b64u(json.dumps({"alg": "HS256", "typ": "at+jwt", "kid": kid}).encode("utf-8"))
    claims_b64 = b64u(json.dumps(claims).encode("utf-8"))
    signing_input = f"{header_b64}.{claims_b64}"
    sig = hmac.new(pub_bytes, signing_input.encode("utf-8"), hashlib.sha256).digest()
    return f"{signing_input}.{b64u(sig)}"


def _tampered_payload(raw_token: str, claims: dict[str, Any], new_tid: str) -> str:
    parts = raw_token.split(".")
    return parts[0] + "." + b64u(json.dumps({**claims, "tid": new_tid}).encode("utf-8")) + "." + parts[2]


def _make_bad_token(env: Any, case: str) -> str:
    t = env.tokens()
    now = int(time.time())
    good_claims = jwt.decode(t["access"], options={"verify_signature": False})
    kid = jwt.get_unverified_header(t["access"])["kid"]
    if case == "wrong_iss":
        return str(env.mint(iss="someone-else"))
    if case == "wrong_aud":
        return str(env.mint(aud="isolutions-ai"))
    if case == "aud_list":
        return str(env.mint(aud=["isolutions-core", "isolutions-ai"]))
    if case == "expired":
        return str(env.mint(iat=now - 400, nbf=now - 400, exp=now - 60))
    if case == "not_yet_valid":
        return str(env.mint(nbf=now + 120))
    if case == "no_sid":
        return str(env.mint(sid=None))
    if case == "no_cep":
        return str(env.mint(cep=None))
    if case == "no_tid":
        return str(env.mint(tid=None))
    if case == "no_pep":
        return str(env.mint(pep=None))
    if case == "no_jti":
        return str(env.mint(jti=None))
    if case == "bad_sub":
        return str(env.mint(sub="not-a-uuid"))
    if case == "bad_tid":
        return str(env.mint(tid="not-a-uuid"))
    if case == "bad_sid":
        return str(env.mint(sid="not-a-uuid"))
    if case == "cep_string":
        return str(env.mint(cep="1"))
    if case == "cep_bool":
        return str(env.mint(cep=True))
    if case == "pep_string":
        return str(env.mint(pep="1"))
    if case == "alg_none":
        return _unsigned({"alg": "none", "typ": "at+jwt", "kid": kid}, good_claims)
    if case == "hs256_confusion":
        return _hs256_confused(env.auth.keyring.jwks(), good_claims, kid)
    if case == "tampered":
        return _tampered_payload(t["access"], good_claims, str(env.tb.pk))
    if case == "unknown_kid":
        return jwt.encode(
            good_claims,
            Ed25519PrivateKey.generate(),
            algorithm="EdDSA",
            headers={"kid": "nope", "typ": "at+jwt"},
        )
    if case == "empty_kid":
        return jwt.encode(
            good_claims,
            env.auth.keyring._private[kid],
            algorithm="EdDSA",
            headers={"kid": "", "typ": "at+jwt"},
        )
    if case == "missing_kid":
        return jwt.encode(
            good_claims,
            env.auth.keyring._private[kid],
            algorithm="EdDSA",
            headers={"typ": "at+jwt"},
        )
    if case == "garbage":
        return "not-a-token"
    if case == "refresh_as_bearer":
        return "opaque-refresh-token-without-dots-or-signature"
    if case == "wrong_typ":
        return jwt.encode(
            good_claims,
            env.auth.keyring._private[kid],
            algorithm="EdDSA",
            headers={"kid": kid, "typ": "JWT"},
        )
    if case == "whitespace_trailing":
        return str(t["access"]) + " "
    if case == "whitespace_leading":
        return " " + str(t["access"])
    if case == "whitespace_internal":
        return str(t["access"])[:10] + " " + str(t["access"])[10:]
    raise AssertionError(f"unknown bad token case: {case}")


def test_django_accepts_valid_token_on_me_and_sync_status(env):
    t = env.tokens()
    epoch = env.people["clerk"].permission_epoch  # tokens() refreshed it; the fixture's grant already moved it
    me = env.api(t["access"], "/api/v1/me")
    assert me.status_code == 200
    assert me.json() == {
        "user_id": str(env.people["clerk"].pk),
        "tenant_id": str(env.ta.pk),
        "display_name": "clerk",
        "permission_epoch": epoch,
    }
    assert me.headers["X-Permission-Epoch"] == str(epoch)
    assert me.headers["X-Request-ID"]
    assert "no-store" in me.headers["Cache-Control"]

    sync = env.api(t["access"], "/api/v1/sync-status/")
    assert sync.status_code == 200
    assert sync.json() == {"status": "ok"}
    assert sync.headers["X-Permission-Epoch"] == str(epoch)
    assert "no-store" in sync.headers["Cache-Control"]


def test_jwks_exposes_public_keys_only(env):
    keys = env.auth.keyring.jwks()["keys"]
    assert keys and all("d" not in k and k["alg"] == "EdDSA" and k["kty"] == "OKP" for k in keys)


@pytest.mark.parametrize(
    "case",
    [
        "wrong_iss",
        "wrong_aud",
        "aud_list",
        "expired",
        "not_yet_valid",
        "no_sid",
        "no_cep",
        "no_tid",
        "no_pep",
        "no_jti",
        "bad_sub",
        "bad_tid",
        "bad_sid",
        "cep_string",
        "cep_bool",
        "pep_string",
        "alg_none",
        "hs256_confusion",
        "tampered",
        "unknown_kid",
        "empty_kid",
        "missing_kid",
        "garbage",
        "refresh_as_bearer",
        "wrong_typ",
        "whitespace_trailing",
        "whitespace_leading",
        "whitespace_internal",
    ],
)
def test_django_rejects_bad_tokens(env, case):
    bad_token = _make_bad_token(env, case)
    problem(env.api(bad_token, "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")


def test_missing_wrong_scheme_and_oversized_authorization_header(env):
    problem(env.client.get("/api/v1/me"), 401, "AUTH_REQUIRED")
    problem(env.client.get("/api/v1/me", headers={"Authorization": "Basic abc"}), 401, "AUTH_TOKEN_INVALID")
    problem(env.client.get("/api/v1/me", headers={"Authorization": "Bearer "}), 401, "AUTH_TOKEN_INVALID")
    problem(env.client.get("/api/v1/me", headers={"Authorization": "Bearer"}), 401, "AUTH_TOKEN_INVALID")
    oversized = "Bearer " + ("a" * 8200)
    problem(env.client.get("/api/v1/me", headers={"Authorization": oversized}), 401, "AUTH_TOKEN_INVALID")
    # Control: valid token within 8192 bytes succeeds
    t = env.tokens()
    assert len(f"Bearer {t['access']}") < 8192
    assert env.api(t["access"], "/api/v1/me").status_code == 200


def test_clock_leeway_tolerates_30s_on_iat_nbf_but_never_extends_exp(env):
    now = int(time.time())
    u = env.people["clerk"]
    # Within 30s clock skew on iat/nbf: accepted when session is active
    sess = env.auth.create_session(str(u.pk), str(env.ta.pk))
    skewed_ok = env.mint(sid=sess["sid"], iat=now + 20, nbf=now + 20, exp=now + 290)
    assert env.api(skewed_ok, "/api/v1/me").status_code == 200

    # Beyond 30s clock skew on nbf: rejected
    skewed_far = env.mint(sid=sess["sid"], iat=now, nbf=now + 45, exp=now + 300)
    problem(env.api(skewed_far, "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")

    # Expired by 5s (inside 30s): MUST STILL BE REJECTED because leeway never extends exp
    just_expired = env.mint(sid=sess["sid"], iat=now - 305, nbf=now - 305, exp=now - 5)
    problem(env.api(just_expired, "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")


def test_access_lifetime_hard_limit(env):
    now = int(time.time())
    u = env.people["clerk"]
    sess = env.auth.create_session(str(u.pk), str(env.ta.pk))
    problem(env.api(env.mint(sid=sess["sid"], exp=now + 301, iat=now), "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")
    problem(
        env.api(env.mint(sid=sess["sid"], exp=now, iat=now - 300, nbf=now - 300), "/api/v1/me"),
        401,
        "AUTH_TOKEN_INVALID",
    )


def test_planned_key_rotation_keeps_users_signed_in(env):
    from core.identity import runtime

    old = env.tokens()
    assert env.api(old["access"], "/api/v1/me").status_code == 200

    new_kid = env.auth.keyring.publish()  # 1. publish new public key
    runtime.jwks.clear()  # 2. simulate JWKS cache refresh
    env.auth.keyring.activate(new_kid)  # 3. start signing with new key
    fresh = env.tokens()
    assert jwt.get_unverified_header(fresh["access"])["kid"] == new_kid
    assert env.api(fresh["access"], "/api/v1/me").status_code == 200
    assert env.api(old["access"], "/api/v1/me").status_code == 200  # old key still published

    old_kid = jwt.get_unverified_header(old["access"])["kid"]
    env.auth.keyring.retire(old_kid)  # 4. retire old key after token expiry
    runtime.jwks.clear()
    problem(env.api(old["access"], "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")
    assert env.api(fresh["access"], "/api/v1/me").status_code == 200


def test_emergency_key_removal_rejects_leaked_key_tokens(env):
    from core.identity import runtime

    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    leaked = jwt.get_unverified_header(t["access"])["kid"]
    env.auth.keyring.rotate()
    env.auth.keyring.retire(leaked)
    runtime.jwks.fetched_at -= 60  # simulate 60s JWKS TTL expiry without clearing cached keys
    problem(env.api(t["access"], "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")
    fresh = env.tokens()
    assert env.api(fresh["access"], "/api/v1/me").status_code == 200


def test_unknown_kid_does_not_cause_jwks_fetch_storm_and_refetches_after_30s(env):
    from core.identity import runtime

    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    first_attempt = runtime.jwks.last_attempt

    for _ in range(5):
        unknown = jwt.encode(
            {"a": 1},
            Ed25519PrivateKey.generate(),
            algorithm="EdDSA",
            headers={"kid": "random-kid", "typ": "at+jwt"},
        )
        problem(env.api(unknown, "/api/v1/me"), 401, "AUTH_TOKEN_INVALID")
    assert runtime.jwks.last_attempt == first_attempt  # throttled within 30s

    # Control: after >=30s, unknown kid DOES trigger a refetch
    runtime.jwks.last_attempt -= 31
    new_kid = env.auth.keyring.rotate()
    fresh = env.tokens()
    assert jwt.get_unverified_header(fresh["access"])["kid"] == new_kid
    assert env.api(fresh["access"], "/api/v1/me").status_code == 200
    assert runtime.jwks.last_attempt > first_attempt


def test_expired_keys_cannot_be_used_on_jwks_outage(env):
    from core.identity import runtime

    t = env.tokens()
    assert env.api(t["access"], "/api/v1/me").status_code == 200
    runtime.jwks.fetched_at -= 60
    env.auth.jwks_down = True
    problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")


@pytest.mark.parametrize(
    "change",
    [
        {"crv": "Ed448"},
        {"alg": "HS256"},
        {"use": "enc"},
        {"kty": "RSA"},
        {"kid": ""},
        {"d": "private-material"},
    ],
)
def test_bad_jwks_key_attributes_fail_closed(env, change):
    from core.identity import runtime

    t = env.tokens()
    key = dict(env.auth.keyring.jwks()["keys"][0])
    env.auth.jwks_override = {"keys": [{**key, **change}]}
    runtime.jwks.clear()
    problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")


def test_empty_or_duplicate_or_malformed_jwks_fails_closed(env):
    from core.identity import runtime

    t = env.tokens()
    key = dict(env.auth.keyring.jwks()["keys"][0])
    bad_cases: tuple[dict[str, Any], ...] = ({"keys": []}, {"keys": [key, key]}, {"not_keys": []})
    for bad_jwks in bad_cases:
        env.auth.jwks_override = bad_jwks
        runtime.jwks.clear()
        problem(env.api(t["access"], "/api/v1/me"), 503, "AUTH_UNAVAILABLE")

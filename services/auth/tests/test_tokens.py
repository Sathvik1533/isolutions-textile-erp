"""Token issuance, Ed25519 JWKS export, key rotation, and internal service-credential enforcement."""

from __future__ import annotations

import jwt
import pytest

from tests.conftest import AuthHarness, assert_problem

pytestmark = pytest.mark.anyio


async def test_access_token_shape_and_refresh_opaque(auth_harness: AuthHarness) -> None:
    r = await auth_harness.login()
    assert r.status_code == 200
    assert r.headers.get("cache-control") == "no-store"
    t = r.json()
    assert t["token_type"] == "Bearer"
    assert t["expires_in"] == 300

    header = jwt.get_unverified_header(t["access"])
    claims = jwt.decode(t["access"], options={"verify_signature": False})
    assert header["alg"] == "EdDSA"
    assert header["typ"] == "at+jwt"
    assert header["kid"] == "test-1"
    assert set(claims) == {"iss", "aud", "sub", "tid", "sid", "cep", "pep", "iat", "nbf", "exp", "jti"}
    assert claims["iss"] == "isolutions-auth"
    assert claims["aud"] == "isolutions-core"
    assert claims["exp"] - claims["iat"] == 300
    assert claims["nbf"] == claims["iat"]
    assert "." not in t["refresh"] and len(t["refresh"]) >= 40


async def test_jwks_exposes_public_keys_only_and_no_store(auth_harness: AuthHarness) -> None:
    resp = await auth_harness.client.get("/internal/v1/jwks")
    assert resp.status_code == 200
    assert resp.headers.get("cache-control") == "no-store"
    keys = resp.json()["keys"]
    assert len(keys) == 1
    k = keys[0]
    assert k["kty"] == "OKP"
    assert k["crv"] == "Ed25519"
    assert k["use"] == "sig"
    assert k["alg"] == "EdDSA"
    assert k["kid"] == "test-1"
    assert "d" not in k


async def test_planned_key_rotation_publish_activate_retire(auth_harness: AuthHarness) -> None:
    old = await auth_harness.tokens()
    old_kid = jwt.get_unverified_header(old["access"])["kid"]

    new_kid = auth_harness.keyring.publish()
    keys_after_publish = (await auth_harness.client.get("/internal/v1/jwks")).json()["keys"]
    assert {k["kid"] for k in keys_after_publish} == {old_kid, new_kid}

    # Still signing with old_kid until activate()
    still_old = await auth_harness.tokens()
    assert jwt.get_unverified_header(still_old["access"])["kid"] == old_kid

    auth_harness.keyring.activate(new_kid)
    fresh = await auth_harness.tokens()
    assert jwt.get_unverified_header(fresh["access"])["kid"] == new_kid

    # Cannot retire active key (negative), must retire old_kid (control)
    with pytest.raises(ValueError, match="active"):
        auth_harness.keyring.retire(new_kid)

    auth_harness.keyring.retire(old_kid)
    keys_after_retire = (await auth_harness.client.get("/internal/v1/jwks")).json()["keys"]
    assert [k["kid"] for k in keys_after_retire] == [new_kid]
    assert all("d" not in k for k in keys_after_retire)

    # New token validates cleanly against public JWK from /internal/v1/jwks
    jwk_obj = jwt.PyJWK.from_dict(keys_after_retire[0])
    decoded = jwt.decode(
        fresh["access"],
        jwk_obj.key,
        algorithms=["EdDSA"],
        issuer="isolutions-auth",
        audience="isolutions-core",
    )
    assert decoded["sub"] == str(auth_harness.core_dir.users["clerk"].user_id)


async def test_emergency_rotation_and_refresh_issues_under_new_key(auth_harness: AuthHarness) -> None:
    t = await auth_harness.tokens()
    leaked_kid = jwt.get_unverified_header(t["access"])["kid"]
    new_kid = auth_harness.keyring.rotate()
    auth_harness.keyring.retire(leaked_kid)

    keys = (await auth_harness.client.get("/internal/v1/jwks")).json()["keys"]
    assert [k["kid"] for k in keys] == [new_kid]

    refreshed = await auth_harness.refresh(t["refresh"])
    assert refreshed.status_code == 200
    assert jwt.get_unverified_header(refreshed.json()["access"])["kid"] == new_kid


@pytest.mark.parametrize(
    "bad_token",
    [
        "",
        "wrong-token",
        "Bearer change-me-core-only",
    ],
)
async def test_internal_endpoints_require_service_credential(auth_harness: AuthHarness, bad_token: str) -> None:
    t = await auth_harness.tokens()
    claims = jwt.decode(t["access"], options={"verify_signature": False})
    headers = {"X-Request-ID": "svcauth12345"}
    if bad_token:
        headers["X-Service-Token"] = bad_token

    r1 = await auth_harness.client.post(
        "/internal/v1/sessions/introspect",
        headers=headers,
        json={"sid": claims["sid"], "uid": claims["sub"], "tid": claims["tid"], "cep": claims["cep"], "touch": False},
    )
    assert_problem(r1, 401, "SERVICE_UNAUTHORIZED")

    r2 = await auth_harness.client.post(
        f"/internal/v1/users/{claims['sub']}/revoke-all",
        headers=headers,
        json={"reason": "test", "event_id": "evt-1"},
    )
    assert_problem(r2, 401, "SERVICE_UNAUTHORIZED")

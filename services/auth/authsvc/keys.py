"""Ed25519 signing key loading, key ring rotation, and JWT signing (D14).

Only the auth service holds private keys; only public JWKs ever leave it.
Loading fails closed: missing file, unreadable file, not PEM, encrypted, or not Ed25519 all stop start-up.
Error messages never contain key material, and repr outputs are redacted.
"""

from __future__ import annotations

import base64
import time
import uuid
from pathlib import Path
from typing import Any

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

MAX_KEY_FILE_BYTES = 4096  # an Ed25519 PEM is about 120 bytes; refuse anything absurd
MAX_ACCESS_LIFETIME_SECONDS = 300


class SigningKeyError(RuntimeError):
    """The signing key could not be loaded."""


class SigningKey:
    __slots__ = ("_private", "kid")

    def __init__(self, private: Ed25519PrivateKey, kid: str) -> None:
        self._private = private
        self.kid = kid

    def __repr__(self) -> str:
        return f"SigningKey(kid={self.kid!r}, private=<redacted>)"

    @property
    def private_key(self) -> Ed25519PrivateKey:
        return self._private

    def public_jwk(self) -> dict[str, Any]:
        raw = self._private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        x = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
        return {"kty": "OKP", "crv": "Ed25519", "x": x, "kid": self.kid, "use": "sig", "alg": "EdDSA"}


class KeyRing:
    """Manages active and published Ed25519 keys for planned and emergency key rotation."""

    def __init__(self, primary: SigningKey) -> None:
        self._keys: dict[str, SigningKey] = {primary.kid: primary}
        self.active_kid: str = primary.kid

    def __repr__(self) -> str:
        return f"KeyRing(active_kid={self.active_kid!r}, kids={list(self._keys)!r}, private=<redacted>)"

    def publish(self, key: SigningKey | None = None, *, kid: str | None = None) -> str:
        """Step 1 of planned rotation: publish a new public key without signing with it yet."""
        if key is not None:
            target_kid = key.kid
            if target_kid in self._keys:
                raise ValueError(f"Key id {target_kid!r} already exists in key ring")
            self._keys[target_kid] = key
            return target_kid
        target_kid = kid or uuid.uuid4().hex[:16]
        if target_kid in self._keys:
            raise ValueError(f"Key id {target_kid!r} already exists in key ring")
        self._keys[target_kid] = SigningKey(Ed25519PrivateKey.generate(), target_kid)
        return target_kid

    def activate(self, kid: str) -> None:
        """Step 2 (after verifiers refresh their JWKS cache): sign new tokens with this key."""
        if kid not in self._keys:
            raise KeyError(f"Unknown key id {kid!r}")
        self.active_kid = kid

    def rotate(self, key: SigningKey | None = None, *, kid: str | None = None) -> str:
        """Publish and immediately activate a new signing key."""
        new_kid = self.publish(key, kid=kid)
        self.activate(new_kid)
        return new_kid

    def retire(self, kid: str) -> None:
        """Remove a non-active key from the ring and JWKS."""
        if kid == self.active_kid:
            raise ValueError("rotate before retiring the active key")
        self._keys.pop(kid, None)

    def jwks(self) -> dict[str, list[dict[str, Any]]]:
        """Export public JWKs only; private material ('d') is never included."""
        return {"keys": [sk.public_jwk() for sk in self._keys.values()]}

    def sign(self, claims: dict[str, Any], kid: str | None = None) -> str:
        target_kid = kid or self.active_kid
        sk = self._keys[target_kid]
        return jwt.encode(
            claims,
            sk.private_key,
            algorithm="EdDSA",
            headers={"kid": target_kid, "typ": "at+jwt"},
        )

    def issue_access_token(
        self,
        *,
        user_id: uuid.UUID | str,
        tenant_id: uuid.UUID | str,
        sid: uuid.UUID | str,
        cep: int,
        pep: int,
        ttl_seconds: int,
        issuer: str = "isolutions-auth",
        audience: str = "isolutions-core",
    ) -> str:
        if not 0 < ttl_seconds <= MAX_ACCESS_LIFETIME_SECONDS:
            raise ValueError(f"Access token lifetime must be between 1 and {MAX_ACCESS_LIFETIME_SECONDS} seconds")
        now = int(time.time())
        claims: dict[str, Any] = {
            "iss": issuer,
            "aud": audience,
            "sub": str(user_id),
            "tid": str(tenant_id),
            "sid": str(sid),
            "cep": cep,
            "pep": pep,
            "iat": now,
            "nbf": now,
            "exp": now + ttl_seconds,
            "jti": uuid.uuid4().hex,
        }
        return self.sign(claims)


def load_signing_key(path: str, kid: str) -> SigningKey:
    file = Path(path)
    try:
        if not file.is_file():
            raise SigningKeyError("AUTH_SIGNING_KEY_FILE does not point to a readable file")
        if file.stat().st_size > MAX_KEY_FILE_BYTES:
            raise SigningKeyError("AUTH_SIGNING_KEY_FILE is too large to be an Ed25519 key")
        data = file.read_bytes()
    except OSError:
        raise SigningKeyError("AUTH_SIGNING_KEY_FILE could not be read") from None
    try:
        key = serialization.load_pem_private_key(data, password=None)
    except TypeError:
        raise SigningKeyError("AUTH_SIGNING_KEY_FILE is encrypted; mount an unencrypted key from the store") from None
    except Exception:  # noqa: BLE001  any parse failure: never echo the bytes
        raise SigningKeyError("AUTH_SIGNING_KEY_FILE is not a valid PEM private key") from None
    if not isinstance(key, Ed25519PrivateKey):
        raise SigningKeyError("AUTH_SIGNING_KEY_FILE must be an Ed25519 key (D14: EdDSA only)")
    return SigningKey(key, kid)

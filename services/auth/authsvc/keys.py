"""Ed25519 signing key loading (D14). Only the auth service holds a private key; only public JWKs ever leave it.

Loading fails closed: missing file, unreadable file, not PEM, encrypted, or not Ed25519 all stop start-up.
Error messages never contain key material, and the key object's repr is redacted.
"""

import base64
from pathlib import Path
from typing import Any

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

MAX_KEY_FILE_BYTES = 4096  # an Ed25519 PEM is about 120 bytes; refuse anything absurd


class SigningKeyError(RuntimeError):
    """The signing key could not be loaded."""


class SigningKey:
    __slots__ = ("_private", "kid")

    def __init__(self, private: Ed25519PrivateKey, kid: str) -> None:
        self._private = private
        self.kid = kid

    def __repr__(self) -> str:
        return f"SigningKey(kid={self.kid!r}, private=<redacted>)"

    def public_jwk(self) -> dict[str, Any]:
        raw = self._private.public_key().public_bytes(serialization.Encoding.Raw, serialization.PublicFormat.Raw)
        x = base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")
        return {"kty": "OKP", "crv": "Ed25519", "x": x, "kid": self.kid, "use": "sig", "alg": "EdDSA"}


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

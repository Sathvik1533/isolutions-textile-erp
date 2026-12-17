"""Signing keys. Private keys never leave this object; only public JWKs are exported."""
import json
import uuid

import jwt
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from jwt.algorithms import OKPAlgorithm


class KeyRing:
    def __init__(self) -> None:
        self._private: dict[str, Ed25519PrivateKey] = {}
        self.active_kid = ""
        self.rotate()

    def publish(self) -> str:
        """Step 1 of a planned rotation: publish a new public key without signing with it yet."""
        kid = uuid.uuid4().hex[:16]
        self._private[kid] = Ed25519PrivateKey.generate()
        return kid

    def activate(self, kid: str) -> None:
        """Step 2 (after verifiers have refreshed their JWKS cache): sign new tokens with this key."""
        self.active_kid = kid

    def rotate(self) -> str:
        kid = self.publish()
        self.activate(kid)
        return kid

    def retire(self, kid: str) -> None:
        if kid == self.active_kid:
            raise ValueError("rotate before retiring the active key")
        self._private.pop(kid, None)

    def jwks(self) -> dict:
        keys = []
        for kid, private in self._private.items():
            jwk = json.loads(OKPAlgorithm.to_jwk(private.public_key()))
            jwk.update({"kid": kid, "use": "sig", "alg": "EdDSA"})
            keys.append(jwk)
        return {"keys": keys}

    def sign(self, claims: dict, kid: str | None = None) -> str:
        kid = kid or self.active_kid
        return jwt.encode(claims, self._private[kid], algorithm="EdDSA", headers={"kid": kid, "typ": "at+jwt"})


keyring = KeyRing()

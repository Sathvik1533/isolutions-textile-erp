from pathlib import Path

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.asymmetric.types import PrivateKeyTypes

from authsvc.keys import SigningKeyError, load_signing_key


def _pem(key: PrivateKeyTypes, password: bytes | None = None) -> bytes:
    enc = serialization.BestAvailableEncryption(password) if password else serialization.NoEncryption()
    return key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, enc)


def test_valid_ed25519_key_loads_and_exports_only_public_material(key_file):
    key = load_signing_key(str(key_file), "test-1")
    jwk = key.public_jwk()
    assert jwk["kty"] == "OKP" and jwk["crv"] == "Ed25519" and jwk["alg"] == "EdDSA" and jwk["use"] == "sig"
    assert jwk["kid"] == "test-1" and len(jwk["x"]) == 43  # 32 raw bytes, base64url without padding
    assert "d" not in jwk  # "d" would be the private part


def test_repr_never_shows_key_material(key_file):
    key = load_signing_key(str(key_file), "test-1")
    text = repr(key) + str(key)
    assert "redacted" in text and "PRIVATE" not in text and key_file.read_text()[40:70] not in text


def test_missing_file_fails_closed(tmp_path):
    with pytest.raises(SigningKeyError, match="does not point to a readable file"):
        load_signing_key(str(tmp_path / "absent.pem"), "k")


def test_directory_instead_of_file_fails_closed(tmp_path):
    with pytest.raises(SigningKeyError):
        load_signing_key(str(tmp_path), "k")


@pytest.mark.parametrize(
    "make",
    [
        lambda: _pem(rsa.generate_private_key(public_exponent=65537, key_size=2048)),
        lambda: _pem(ec.generate_private_key(ec.SECP256R1())),
    ],
    ids=["rsa", "ec-p256"],
)
def test_non_ed25519_keys_are_refused(tmp_path, make):
    path = tmp_path / "other.pem"
    path.write_bytes(make())
    with pytest.raises(SigningKeyError, match="Ed25519"):
        load_signing_key(str(path), "k")


def test_encrypted_key_is_refused(tmp_path):
    path = tmp_path / "enc.pem"
    path.write_bytes(_pem(Ed25519PrivateKey.generate(), b"pw"))
    with pytest.raises(SigningKeyError, match="encrypted"):
        load_signing_key(str(path), "k")


def test_garbage_is_refused_without_echoing_it(tmp_path):
    path = tmp_path / "junk.pem"
    path.write_text("-----BEGIN PRIVATE KEY-----\nSECRETLOOKINGJUNK\n-----END PRIVATE KEY-----\n")
    with pytest.raises(SigningKeyError) as exc:
        load_signing_key(str(path), "k")
    assert "SECRETLOOKINGJUNK" not in str(exc.value)


def test_public_key_file_is_refused(tmp_path):
    path = tmp_path / "pub.pem"
    pub = Ed25519PrivateKey.generate().public_key()
    path.write_bytes(pub.public_bytes(serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo))
    with pytest.raises(SigningKeyError):
        load_signing_key(str(path), "k")


def test_oversized_file_is_refused(tmp_path):
    path = tmp_path / "big.pem"
    path.write_bytes(b"x" * 5000)
    with pytest.raises(SigningKeyError, match="too large"):
        load_signing_key(str(path), "k")


def test_two_loads_of_one_file_give_the_same_public_key(key_file: Path):
    assert (
        load_signing_key(str(key_file), "a").public_jwk()["x"] == load_signing_key(str(key_file), "a").public_jwk()["x"]
    )

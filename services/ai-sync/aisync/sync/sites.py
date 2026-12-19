"""Connector site credentials (proposed DECISIONS #76): one random 256-bit secret per site, shown once, stored only as
its SHA-256 hash. A hash without a salt is enough here because the secret is random and long, not a password a person
chose. Run with the owner credential, never the runtime role:

    AISYNC_ADMIN_DATABASE_URL=... python -m aisync.sync.sites add <site_id> <tenant_id>
    AISYNC_ADMIN_DATABASE_URL=... python -m aisync.sync.sites rotate <site_id>
    AISYNC_ADMIN_DATABASE_URL=... python -m aisync.sync.sites revoke <site_id>

The connector presents "<site_id>.<secret>" as a Bearer credential; the cloud derives the tenant from the site.
"""

import hashlib
import os
import re
import secrets
import sys

import psycopg

NAME = re.compile(r"[A-Za-z0-9._-]{1,64}", re.ASCII)


class SiteExists(Exception):
    pass


class SiteNotFound(Exception):
    pass


def secret_hash(secret: str) -> bytes:
    return hashlib.sha256(secret.encode()).digest()


def _check(**names: str) -> None:
    for label, value in names.items():
        if not NAME.fullmatch(value):
            raise ValueError(f"{label} must be 1 to 64 letters, digits, '.', '_' or '-'")


def create_site(database_url: str, *, site_id: str, tenant_id: str) -> str:
    _check(site_id=site_id, tenant_id=tenant_id)
    secret = secrets.token_urlsafe(32)
    try:
        with psycopg.connect(database_url) as conn:
            conn.execute(
                "INSERT INTO aisync.sync_sites (site_id, tenant_id, secret_hash) VALUES (%s, %s, %s)",
                (site_id, tenant_id, secret_hash(secret)),
            )
    except psycopg.errors.UniqueViolation:
        raise SiteExists(site_id) from None
    return secret


def rotate_site(database_url: str, *, site_id: str) -> str:
    secret = secrets.token_urlsafe(32)
    with psycopg.connect(database_url) as conn:
        row = conn.execute(
            "UPDATE aisync.sync_sites SET secret_hash = %s, rotated_at = now() "
            "WHERE site_id = %s AND revoked_at IS NULL RETURNING 1",
            (secret_hash(secret), site_id),
        ).fetchone()
    if row is None:
        raise SiteNotFound(site_id)
    return secret


def revoke_site(database_url: str, *, site_id: str) -> None:
    with psycopg.connect(database_url) as conn:
        row = conn.execute(
            "UPDATE aisync.sync_sites SET revoked_at = now() WHERE site_id = %s AND revoked_at IS NULL RETURNING 1",
            (site_id,),
        ).fetchone()
    if row is None:
        raise SiteNotFound(site_id)


def main(argv: list[str]) -> int:
    url = os.environ.get("AISYNC_ADMIN_DATABASE_URL", "")
    if not url:
        print("AISYNC_ADMIN_DATABASE_URL is required (the owner credential)", file=sys.stderr)
        return 2
    match argv:
        case ["add", site_id, tenant_id]:
            secret = create_site(url, site_id=site_id, tenant_id=tenant_id)
        case ["rotate", site_id]:
            secret = rotate_site(url, site_id=site_id)
        case ["revoke", site_id]:
            revoke_site(url, site_id=site_id)
            print(f"revoked {site_id}", file=sys.stderr)
            return 0
        case _:
            print("usage: python -m aisync.sync.sites (add SITE TENANT | rotate SITE | revoke SITE)", file=sys.stderr)
            return 2
    print("Shown once. Store it in the connector's protected settings, never in a file in the repo.", file=sys.stderr)
    print(f"{site_id}.{secret}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

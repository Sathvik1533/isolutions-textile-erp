#!/bin/sh
# Generate local development fixtures once. mkdir refuses to replace an existing set.
set -eu
cd "$(dirname "$0")/.."
umask 077
mkdir secrets
for name in postgres_admin core_app core_migrator auth_app auth_migrator aisync_app aisync_migrator \
            cache_password broker_password session_password django_key service_token_from_auth; do
    openssl rand -hex 32 > "secrets/$name"
done
openssl genpkey -algorithm ED25519 -out secrets/auth_signing_key.pem
# Compose bind-mounts individual files into containers with different non-root UIDs.
# Host traversal remains owner-only on the enclosing directory.
chmod 0444 secrets/*

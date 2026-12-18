#!/bin/sh
set -eu
umask 077
# Store only a hash in the ephemeral ACL file. No password in argv or inspect.
password=$(cat /run/secrets/valkey_password)
test -n "$password"
digest=$(printf %s "$password" | sha256sum)
printf 'user default on #%s ~* &* +@all\n' "${digest%% *}" > /tmp/users.acl
exec valkey-server --aclfile /tmp/users.acl --maxmemory "$MAXMEMORY" \
    --maxmemory-policy "$POLICY" --appendonly "$AOF" --save "" --dir /data

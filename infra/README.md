# Local backend foundation

From the repository root, run `sh infra/compose/init-secrets.sh` once. It creates
`infra/secrets/` with random credentials and a disposable Ed25519 key. The script
refuses to replace an existing directory. Keep the directory private (0700). The
files inside are readable by the different non-root container users. Keep the
passwords paired with their database volume across restarts.

Set `COMPOSE_FILE=infra/compose.yaml` in the shell with `export`. Inspect a profile
without starting Docker, for example `docker compose -p isolutions --profile auth config -q`.
Available profiles are `core`, `auth`, `ai`, `cache`, `session` and `full`.
Compose prefixes its containers, network and volumes with the project name.
Only the full profile starts the loopback Nginx proxy. Connect to
`http://127.0.0.1:18000/readyz` for core, port 18001 for auth and 18002 for
ai-sync. Each listener forwards GET and HEAD on the exact paths /healthz and
/readyz. Partial service profiles remain private. All backend containers attach
only to the internal default network. Nginx also joins ingress and has no secrets.
It runs as UID 101 with a 48 MiB cap, 0.25 CPU and 16 PIDs.

The full profile runs in GitHub Actions. PostgreSQL starts first, bootstrap applies
role grants in one transaction, and Django's migration job uses the core migrator.
Each runtime role has access to its own schema. Auth and ai-sync have reserved
migration roles for their future tables. The worker health probe asks the named
Celery worker to reply through the broker. That reply checks reachability. Slice 7
tests actual task delivery and recovery.

Follow decision 45 on the Mac. Check `memory_pressure` before any local container
run, build one image at a time and limit the smoke test to one service. Use
`docker compose -p isolutions down` with the same file and profiles to stop it.
Preserve volumes. CI runs `python3 infra/compose/verify.py` against its disposable
stack. Local static checks give development evidence only.

# CX5 local connection-budget spike

Run from the repository root on the local Docker daemon. This creates isolated,
synthetic PostgreSQL 17.11 fixtures and publishes zero ports. Use one run at a
time and check `memory_pressure` before running on the development Mac.

```sh
python3.13 -W error::DeprecationWarning -m unittest discover -s infra/tenancy-spike
docker build --memory 512m -f infra/tenancy-spike/Dockerfile.pooler -t isolutions-pgbouncer:cx5 infra/tenancy-spike
APP_ENV=local python3.13 infra/tenancy-spike/run.py --image isolutions-aisync:cx1 --pooler-image isolutions-pgbouncer:cx5
APP_ENV=local python3.13 infra/tenancy-spike/run.py --image isolutions-aisync:cx1 --pooler-image isolutions-pgbouncer:cx5 --tenants 30
APP_ENV=local python3.13 infra/tenancy-spike/run.py --image isolutions-aisync:cx1 --max-connections 429
APP_ENV=local python3.13 infra/tenancy-spike/run.py --image isolutions-aisync:cx1 --inject-loss
```

The tool image needs the repo-pinned psycopg. The pooler uses Debian's signed
package source and the pinned Debian image in the Dockerfile. PgBouncer's
package licence grants ISC-style permission and is included under
`/usr/share/doc/pgbouncer/copyright`. This image is used only in the spike.
Rebuilds may pick up Debian security updates.

The runner creates a role and database for every generated tenant. Each
database holds 1,000 provisional synthetic textile pieces. Runtime roles can
read their own fixture. Positive and negative controls temporarily allow a
connection to prove that table and control-plane permissions still apply.
Identifiers come from the fixture registry. The routing prototype expects
verified claims from its caller. It does not verify tokens or live membership.

The direct benchmark reserves 15 server slots to model Azure's published
reservation, plus three application slots for the observer/admin, the control
plane and migrations. One in-process pool bank enforces
`min(32, max_connections - 15 - 3)`, with at most three sockets per tenant.
Reserved connections are separate from this pool bank. Every checkout counts
active, idle and in-flight opens. At saturation it refuses immediately. A
sleep and explicit eviction drain the idle sockets. The 500 ms idle value is a
test setting. Multiple service processes would need coordinated budgets or a
statically partitioned envelope so their combined maximum remains bounded.

Pooler mode uses one backend per role/database pair, with transaction pooling
and protocol-level named prepared statement tracking. It measures a sequential
query from each client after a transaction-compatibility drill. The connection
counts do not demonstrate production throughput, geographic latency, or a
multi-tenant performance SLO.

Output contains aggregate measurements only. Linux cgroup anonymous bytes and
shared memory are shown separately. They omit file cache and should not be
compared directly to summed process RSS. The fixture locks one checkout at a
time and removes the containers and their anonymous volumes on exit. The
injected-loss command is expected to exit nonzero. Inspect leftover resources
by the exact CX5 label after host or Docker daemon failure.

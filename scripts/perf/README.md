# CX4 synthetic PostgreSQL baseline

Development evidence for iSolutions.aiii. No performance target or production
readiness is implied. This tool always creates its own isolated PostgreSQL 17.11
container. It never accepts a DSN or an existing database/container name.

Run from the repository root with Python 3.13 and a local Docker daemon:

```sh
python3.13 -m unittest discover -s scripts/perf
APP_ENV=local python3.13 scripts/perf/baseline.py --image isolutions-aisync:cx1 --output /tmp/cx4-baseline.json
APP_ENV=local python3.13 scripts/perf/baseline.py --image isolutions-aisync:cx1 --controls-only --output /tmp/cx4-controls.json
```

The local tool image must contain psycopg. The recorded run uses the existing
CX1 image, resolved to its immutable local image ID. Seeding imports the current
`core.synthetic_seed` module from a read-only mount, preserving its synthetic
contract, seed42, one million rows and the five-piece 534.25 fixture. The TEMP
piece table is cloned into `cx4_copy.temp_piece` within the throwaway database.
Only this copy receives the four proposed indexes. Baseline includes the cloned
primary key. The proposals form one bundle; individual index costs are not isolated.
Final ERP schemas, ingestion adapters and real data remain T12 work.

Six report shapes use seven fixed statements because paging has keyset and OFFSET
variants. Both paging variants return identical rows after offset50000. The other
shapes are quality totals, a six-hour UTC date range, Cotton prefix text search,
nested JSON for lot00534, and the largest20 pieces. All filter by one tenant,
defaulting to the largest tenant with45% of the seed. Queries run as a read-only
role, with a30-second statement timeout and query parallelism disabled for the
single-CPU container. Inputs cannot supply SQL. The exact query allowlist and a
bounded ASCII tenant identifier are checked before execution.

Each variant runs30 times with baseline and proposed indexes, both consecutively
warm (one unmeasured warm-up) and after a separate PostgreSQL restart for every
cold sample. Cold means PostgreSQL shared buffers cleared. The Docker VM and host
OS page caches are uncontrolled; this is **not disk-cold evidence**. Warm does not
mean the entire table fits in shared buffers. Defaults and cache churn are visible
in the recorded buffer counts. PostgreSQL execution time comes from EXPLAIN
ANALYZE; it excludes Docker execution, restart and application/network overhead.

The JSON saves p50 (median), p95 (nearest rank), sample count, a representative
p50 plan, scan-node row visits, root shared-buffer hits/reads and temporary writes.
Scan-node row visits multiply actual loops and include filtered rows; bitmap
index and heap stages can visit a row twice. They are work counts, not distinct
business records. Planner statistics and normal host contention can change plans.
No outlier is removed and no latency threshold is applied.

Output creation is exclusive. A second or concurrent run using the same path is
refused. A failed run removes incomplete output, and normal/error cleanup removes
only the generated fixture container and its anonymous volume. There is no volume
prune. Filesystem, Docker-daemon, host-power or SIGKILL failures may interrupt
cleanup; inspect the generated `isolutions.cx4.fixture=true` labelled resources
before any manual removal. Each run has a unique container name, preventing
cross-run database mutation. Concurrent benchmark performance is not validated.

The controls-only run proves actual reader UPDATE refusal (SQLSTATE42501), a
rollback-only unsafe grant control, PostgreSQL kill/restart recovery, identical
fixture results after recovery, and owned-volume removal. Unit controls cover
hostile inputs, wrong environment/remote context, twenty output contenders,
injected disk-write failure and recovery, percentile outliers and unscoped SQL.
Physical disk exhaustion, machine/daemon loss, clock changes, all tenant skews,
production workloads and load testing remain NOT COVERED.

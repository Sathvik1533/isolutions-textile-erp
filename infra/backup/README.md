# Local synthetic backup drill

CX3 for iSolutions.aiii. Python 3.13 and the local Docker daemon are required.
This is a quiescent synthetic-data drill, with no production-readiness claim.

Run boundary tests from the repository root:

```sh
python3.13 -m unittest discover -s infra/backup
```

Run the full one-million-row drill using a locally built ai-sync image containing
the approved migrations and psycopg (the CX1 image was used for recorded evidence):

```sh
APP_ENV=local python3.13 infra/backup/drill.py --image isolutions-aisync:cx1
```

The drill creates PostgreSQL 17.11 on network `none`, publishes no ports, seeds
through `core.synthetic_seed`, migrates through the ai-sync migration entry point,
and writes the mock effect through the application role and function. It verifies
data, schema, roles, grants, database ACLs, search paths, sequences, and actual
claim mutation denials. Temporary archives and owned containers are removed.

For an existing local Compose database, use its actual container name and a new,
private destination directory:

```sh
APP_ENV=local python3.13 infra/backup/backup.py backup isolutions-postgres-1 /private/local/archive
APP_ENV=local python3.13 infra/backup/backup.py restore /private/local/archive
```

The source must be the `isolutions` Compose PostgreSQL service or an explicitly
labelled CX3 fixture. The restore always creates a fresh throwaway database.
`--allow-nonempty` bypasses the nonempty-table guard, without dropping conflicting
objects or promising that arbitrary populated databases can be restored.
Passwords come from container secret files. Never commit or upload archives,
which include role password hashes. Checksums detect accidental corruption;
they do not authenticate an archive. Only restore trusted local archives.

One destination lock prevents simultaneous writers. Remove a stale `.lock` only
after independently confirming its writer stopped. Timeouts bound normal work;
a 600-second container watchdog bounds abandoned fixture lifetime. Host power
loss or a Docker daemon failure can interrupt cleanup. Earlier development runs
exposed anonymous-volume leakage; cleanup now removes only the owned container's
anonymous volumes and has a regression test. Unattributed old volumes are never
pruned automatically.

Recorded timings include verification, are development evidence only, and assume
quiescent fixtures. Concurrent writers can advance sequences outside the exported
MVCC snapshot and cause strict verification to refuse. Global roles are not part
of that snapshot. Offsite storage, encryption, signatures, PITR, live-writer
consistency, final ERP mappings and populated auth-session recovery remain future
work. This command is not a production backup service.

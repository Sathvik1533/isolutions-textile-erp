# connector

The Desktop ERP connector (T13c, brief: [docs/briefs/T13C.md](../docs/briefs/T13C.md)). A .NET worker beside the ERP's SQL Server (DECISIONS #01): it reads committed outbox events and Change Tracking changes and sends them outward over HTTPS. It never opens an inbound port and needs no write permission.

**Status:** slice 1 (source side), on synthetic SQL Server fixtures only. Every ERP table and column name comes from `appsettings.json` (`Connector` section) and is checked against the live catalog at start-up. Not built yet: the cloud ingestion endpoint and site authentication (slice 2), the Windows service installer and signed updates (contract section 15). Business schemas here are TEMP until the real ERP schema arrives (ADR-05).

Run the tests (needs a local SQL Server 2022 with Change Tracking; Docker is fine):

```sh
export ERP_SQLSERVER_URL='Server=127.0.0.1,14333;User ID=sa;Password=<local only>;TrustServerCertificate=True;Encrypt=True'
dotnet build -warnaserror && dotnet test --no-build
```

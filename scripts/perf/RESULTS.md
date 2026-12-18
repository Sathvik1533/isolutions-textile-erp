# CX4 measured development results

Development evidence only. PostgreSQL17.11, one CPU,384MiB, seed42,1M rows, ten tenants; selected tenant holds450,000 rows. Seven statements cover six report shapes. Each row has30 samples. Baseline includes the primary key; indexed means the four-index bundle in baseline.py. Timing is PostgreSQL Execution Time from EXPLAIN ANALYZE.

Cold = PostgreSQL shared buffers after a separate restart before each sample. OS caches uncontrolled. Warm = consecutive samples after an unmeasured warm-up; full table residency is not promised. No latency target, outlier removal or production-readiness claim.

| Query | Index bundle | Cache | p50 ms | p95 ms | Scan row visits | Shared hit/read blocks | Temp written blocks | Plan nodes |
|---|---|---|---:|---:|---:|---|---:|---|
| page_keyset | no | PG cold | 427.361 | 661.626 | 1000000 | 6/25000 | 0 | Limit, Sort, Seq Scan |
| page_keyset | no | warm | 332.877 | 610.152 | 1000000 | 230/24776 | 0 | Limit, Sort, Seq Scan |
| page_offset | no | PG cold | 1412.088 | 1822.512 | 1000000 | 6/25000 | 2711 | Limit, Sort, Seq Scan |
| page_offset | no | warm | 1314.722 | 3730.614 | 1000000 | 326/24680 | 2711 | Limit, Sort, Seq Scan |
| group | no | PG cold | 454.957 | 909.858 | 1000000 | 3/25000 | 0 | Sort, Aggregate, Seq Scan |
| group | no | warm | 280.816 | 540.273 | 1000000 | 451/24552 | 0 | Sort, Aggregate, Seq Scan |
| date_range | no | PG cold | 412.399 | 891.401 | 1000000 | 0/25000 | 0 | Aggregate, Seq Scan |
| date_range | no | warm | 229.774 | 366.307 | 1000000 | 576/24424 | 0 | Aggregate, Seq Scan |
| text_search | no | PG cold | 245.349 | 426.870 | 1000000 | 3/25000 | 0 | Limit, Sort, Seq Scan |
| text_search | no | warm | 242.087 | 693.692 | 1000000 | 643/24360 | 0 | Limit, Sort, Seq Scan |
| nested_json | no | PG cold | 413.343 | 1210.154 | 1000000 | 3/25000 | 0 | Aggregate, Sort, Seq Scan |
| nested_json | no | warm | 172.395 | 275.019 | 1000000 | 579/24424 | 0 | Aggregate, Sort, Seq Scan |
| top_n | no | PG cold | 337.008 | 607.348 | 1000000 | 6/25000 | 0 | Limit, Sort, Seq Scan |
| top_n | no | warm | 286.766 | 749.259 | 1000000 | 934/24072 | 0 | Limit, Sort, Seq Scan |
| page_keyset | yes | PG cold | 0.174 | 0.628 | 50 | 0/5 | 0 | Limit, Index Only Scan |
| page_keyset | yes | warm | 0.111 | 0.236 | 50 | 5/0 | 0 | Limit, Index Only Scan |
| page_offset | yes | PG cold | 12.809 | 23.960 | 50050 | 0/472 | 0 | Limit, Index Only Scan |
| page_offset | yes | warm | 9.669 | 10.287 | 50050 | 472/0 | 0 | Limit, Index Only Scan |
| group | yes | PG cold | 258.904 | 623.642 | 450000 | 3/4143 | 0 | Sort, Aggregate, Index Only Scan |
| group | yes | warm | 185.472 | 197.572 | 450000 | 4146/0 | 0 | Sort, Aggregate, Index Only Scan |
| date_range | yes | PG cold | 35.168 | 60.921 | 116168 | 0/1090 | 0 | Aggregate, Index Only Scan |
| date_range | yes | warm | 28.253 | 32.170 | 116168 | 1090/0 | 0 | Aggregate, Index Only Scan |
| text_search | yes | PG cold | 72.662 | 143.434 | 112504 | 3/1055 | 0 | Limit, Sort, Index Only Scan |
| text_search | yes | warm | 54.416 | 80.324 | 112504 | 1058/0 | 0 | Limit, Sort, Index Only Scan |
| nested_json | yes | PG cold | 0.183 | 0.635 | 5 | 0/4 | 0 | Aggregate, Index Only Scan |
| nested_json | yes | warm | 0.112 | 0.137 | 5 | 4/0 | 0 | Aggregate, Index Only Scan |
| top_n | yes | PG cold | 0.105 | 0.148 | 20 | 0/4 | 0 | Limit, Index Only Scan |
| top_n | yes | warm | 0.046 | 0.080 | 20 | 4/0 | 0 | Limit, Index Only Scan |

Buffers, scan visits and plan are from a representative p50 sample. Scan visits count scan nodes and actual loops, including rejected rows; bitmap stages can revisit rows. Full representative plans are in [results-development.json](results-development.json). Individual raw timing arrays were not persisted in this first run; all30 observations fed each summary. The warm OFFSET outlier remains included (p95 3730.614ms).

## Proposed indexes (throwaway TEMP copy only)

```sql
CREATE INDEX cx4_date_page ON cx4_copy.temp_piece (tenant_id,recorded_at,piece_id) INCLUDE (quantity);
CREATE INDEX cx4_quality ON cx4_copy.temp_piece (tenant_id,quality text_pattern_ops,piece_id) INCLUDE (quantity);
CREATE INDEX cx4_lot ON cx4_copy.temp_piece (tenant_id,lot_code,piece_id) INCLUDE (quantity,design,colour);
CREATE INDEX cx4_top ON cx4_copy.temp_piece (tenant_id,quantity DESC,piece_id);
```

These are candidates, measured together on the disposable copy. Write overhead, index build/storage cost, individual index attribution, other tenants, true disk-cold cache and production query shapes remain NOT COVERED. Planning may choose a different path with other distributions or memory. Final adapters/schema await T12; do not copy these indexes into an ERP schema.

The first full run was collected during implementation before the separate runtime-control addition. The canonical SQL and measurement formulas were unchanged. The final branch CI validates boundary tests; these timings remain local evidence, not exact-head CI performance evidence.

"""Owner-only migration transaction, serialized across processes."""

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool

url = make_url(context.config.attributes["database_url"]).set(drivername="postgresql+psycopg")
engine = create_engine(url, connect_args={"connect_timeout": 2}, hide_parameters=True, poolclass=NullPool)
try:
    with engine.begin() as connection:
        connection.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
        connection.exec_driver_sql("SET LOCAL statement_timeout = '30s'")
        connection.exec_driver_sql("SELECT pg_advisory_xact_lock(701031)")
        owner = connection.exec_driver_sql(
            "SELECT pg_has_role(current_user, nspowner, 'USAGE') FROM pg_namespace WHERE nspname='aisync'"
        ).scalar()
        if not owner:
            raise RuntimeError("Migration requires the aisync schema owner role")
        context.configure(connection=connection, version_table_schema="aisync")
        with context.begin_transaction():
            context.run_migrations()
        connection.exec_driver_sql("REVOKE ALL ON aisync.alembic_version FROM aisync_app")
        connection.exec_driver_sql("GRANT SELECT ON aisync.alembic_version TO aisync_app")
finally:
    engine.dispose()

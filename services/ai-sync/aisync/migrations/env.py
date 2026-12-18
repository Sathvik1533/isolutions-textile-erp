"""Migration connection and transaction boundary."""

from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url

url = make_url(context.config.attributes["database_url"]).set(drivername="postgresql+psycopg")
engine = create_engine(url, connect_args={"connect_timeout": 2}, hide_parameters=True)
with engine.begin() as connection:
    connection.exec_driver_sql("SET LOCAL lock_timeout = '5s'")
    connection.exec_driver_sql("SET LOCAL statement_timeout = '30s'")
    connection.exec_driver_sql("SELECT pg_advisory_xact_lock(701031)")
    context.configure(connection=connection, version_table_schema="aisync")
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()

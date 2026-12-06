"""Alembic environment. Usage (from backend/):
    alembic upgrade head
    alembic revision --autogenerate -m "describe change"
"""
from alembic import context
from app.core.config import get_settings
from app.db.session import Base, make_engine
import app.models.entities  # noqa: F401  (register tables)

target_metadata = Base.metadata


def run():
    engine = make_engine(get_settings().database_url)
    with engine.connect() as conn:
        context.configure(connection=conn, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


run()

"""Research management tables: studies, enrolments, dataset_records, annotation_tasks, model_evaluations.

Revision ID: 0002_research
Revises: 0001_initial
"""
from alembic import op

revision = "0002_research"
down_revision = "0001_initial"
branch_labels = None
depends_on = None
TABLES = ["studies", "enrolments", "dataset_records", "annotation_tasks", "model_evaluations"]


def upgrade():
    from app.db.session import Base
    import app.models.entities  # noqa: F401
    Base.metadata.create_all(bind=op.get_bind(), tables=[Base.metadata.tables[t] for t in TABLES])


def downgrade():
    for t in reversed(TABLES):
        op.drop_table(t)

"""add soft delete to categories, products, orders

Revision ID: a1b2c3d4e5f6
Revises: 2f9e1c63373c
Create Date: 2026-12-03 18:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'a1b2c3d4e5f6'
down_revision: Union[str, Sequence[str], None] = '838059f22771'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    # Add deleted_at column to categories, products, orders
    op.add_column('categories', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('products', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))
    op.add_column('orders', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))

    # Drop existing unique constraints
    op.drop_constraint('categories_name_key', 'categories', type_='unique')
    op.drop_constraint('products_sku_key', 'products', type_='unique')

    # Create partial unique indexes (only for non-deleted rows)
    op.create_index(
        'categories_name_live_uq',
        'categories',
        ['name'],
        unique=True,
        postgresql_where=sa.text('deleted_at IS NULL')
    )
    op.create_index(
        'products_sku_live_uq',
        'products',
        ['sku'],
        unique=True,
        postgresql_where=sa.text('deleted_at IS NULL')
    )

    # Create partial indexes for performance
    op.create_index(
        'products_category_live_idx',
        'products',
        ['category_id'],
        postgresql_where=sa.text('deleted_at IS NULL')
    )
    op.create_index(
        'orders_live_idx',
        'orders',
        ['ordered_at'],
        postgresql_where=sa.text('deleted_at IS NULL')
    )


def downgrade() -> None:
    """Downgrade schema."""
    # Drop partial indexes
    op.drop_index('orders_live_idx', table_name='orders')
    op.drop_index('products_category_live_idx', table_name='products')
    op.drop_index('products_sku_live_uq', table_name='products')
    op.drop_index('categories_name_live_uq', table_name='categories')

    # Restore original unique constraints
    op.create_unique_constraint('products_sku_key', 'products', ['sku'])
    op.create_unique_constraint('categories_name_key', 'categories', ['name'])

    # Drop deleted_at columns
    op.drop_column('orders', 'deleted_at')
    op.drop_column('products', 'deleted_at')
    op.drop_column('categories', 'deleted_at')
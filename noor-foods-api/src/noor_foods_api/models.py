from datetime import UTC, date, datetime, time
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Any

from pydantic import StringConstraints, field_validator
from sqlalchemy import DateTime, Index, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, Relationship, SQLModel


def utc_now() -> datetime:
    return datetime.now(UTC)


class City(SQLModel, table=True):
    __tablename__ = "cities"

    city_id: int | None = Field(default=None, primary_key=True)
    name: str = Field(sa_type=Text, unique=True)
    province: str = Field(sa_type=Text)


class Category(SQLModel, table=True):
    __tablename__ = "categories"
    __table_args__ = (
        Index(
            "categories_name_live_uq",
            "name",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    category_id: int | None = Field(default=None, primary_key=True)
    name: str = Field(sa_type=Text)
    image_url: str | None = Field(default=None, sa_type=Text)
    deleted_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))


class CategoryCreate(SQLModel):
    name: str = Field(min_length=2)
    image_url: str | None = None


class Supplier(SQLModel, table=True):
    __tablename__ = "suppliers"

    supplier_id: int | None = Field(default=None, primary_key=True)
    name: str = Field(sa_type=Text, unique=True)
    city_id: int = Field(foreign_key="cities.city_id")
    phone: str = Field(sa_type=Text)


class Customer(SQLModel, table=True):
    __tablename__ = "customers"

    customer_id: int | None = Field(default=None, primary_key=True)
    full_name: str = Field(sa_type=Text)
    email: str = Field(sa_type=Text, unique=True)
    phone: str | None = Field(default=None, sa_type=Text)
    city_id: int = Field(foreign_key="cities.city_id")
    referred_by: int | None = Field(
        default=None, foreign_key="customers.customer_id", ondelete="SET NULL"
    )
    signed_up_at: datetime = Field(sa_type=DateTime(timezone=True))
    is_active: bool = True


class Rider(SQLModel, table=True):
    __tablename__ = "riders"

    rider_id: int | None = Field(default=None, primary_key=True)
    full_name: str = Field(sa_type=Text)
    city_id: int = Field(foreign_key="cities.city_id")
    vehicle: str = Field(sa_type=Text)
    hired_on: date


class DiscountCode(SQLModel, table=True):
    __tablename__ = "discount_codes"

    code: str = Field(sa_type=Text, primary_key=True)
    percent_off: int
    valid_from: date
    valid_to: date


class OrderStatus(StrEnum):
    pending = "pending"
    confirmed = "confirmed"
    out_for_delivery = "out_for_delivery"
    delivered = "delivered"
    cancelled = "cancelled"


class Order(SQLModel, table=True):
    __tablename__ = "orders"
    __table_args__ = (
        Index(
            "orders_live_idx",
            "ordered_at",
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    order_id: int | None = Field(default=None, primary_key=True)
    customer_id: int = Field(foreign_key="customers.customer_id")
    ordered_at: datetime = Field(
        default_factory=utc_now, sa_type=DateTime(timezone=True)
    )
    status: OrderStatus = Field(default=OrderStatus.pending, sa_type=Text)
    rider_id: int | None = Field(
        default=None, foreign_key="riders.rider_id", ondelete="SET NULL"
    )
    discount_code: str | None = Field(
        default=None, sa_type=Text, foreign_key="discount_codes.code"
    )
    delivery_fee: Decimal = Field(
        default=Decimal("0"), max_digits=10, decimal_places=2
    )
    delivered_at: datetime | None = Field(
        default=None, sa_type=DateTime(timezone=True)
    )
    deleted_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))

    customer: Customer = Relationship()
    items: list[OrderItem] = Relationship(back_populates="order")

    @property
    def customer_name(self) -> str:
        return self.customer.full_name

    @property
    def items_total(self) -> Decimal:
        return sum((item.line_total for item in self.items), Decimal("0"))


class OrderItem(SQLModel, table=True):
    __tablename__ = "order_items"

    order_id: int | None = Field(
        default=None,
        foreign_key="orders.order_id",
        primary_key=True,
        ondelete="CASCADE",
    )
    product_id: int = Field(foreign_key="products.product_id", primary_key=True)
    quantity: int
    unit_price: Decimal = Field(max_digits=10, decimal_places=2)

    order: Order = Relationship(back_populates="items")
    product: Product = Relationship()

    @property
    def product_name(self) -> str:
        return self.product.name

    @property
    def line_total(self) -> Decimal:
        return self.unit_price * self.quantity


class OrderItemRead(SQLModel):
    product_id: int
    product_name: str
    quantity: int
    unit_price: Decimal
    line_total: Decimal


class OrderRead(SQLModel):
    order_id: int
    customer_id: int
    customer_name: str
    status: OrderStatus
    ordered_at: datetime
    delivered_at: datetime | None
    delivery_fee: Decimal
    rider_id: int | None
    discount_code: str | None
    deleted_at: datetime | None


class OrderDetail(OrderRead):
    items: list[OrderItemRead]
    items_total: Decimal


class OrderItemCreate(SQLModel):
    product_id: int
    quantity: int = Field(gt=0)


def _reject_duplicate_products(items: list[OrderItemCreate]) -> None:
    product_ids = [item.product_id for item in items]
    if len(product_ids) != len(set(product_ids)):
        raise ValueError(
            "Each product can appear only once in an order. "
            "Increase its quantity instead."
        )


class OrderCreate(SQLModel):
    customer_id: int
    rider_id: int | None = None
    discount_code: str | None = None
    delivery_fee: Decimal = Field(
        default=Decimal("0"), max_digits=10, decimal_places=2, ge=0
    )
    status: OrderStatus = OrderStatus.pending
    items: list[OrderItemCreate] = Field(min_length=1)

    @field_validator("items")
    @classmethod
    def items_are_unique(
        cls, items: list[OrderItemCreate]
    ) -> list[OrderItemCreate]:
        _reject_duplicate_products(items)
        return items


class OrderUpdate(SQLModel):
    status: OrderStatus | None = None
    rider_id: int | None = None
    discount_code: str | None = None
    delivery_fee: Decimal | None = Field(
        default=None, max_digits=10, decimal_places=2, ge=0
    )
    delivered_at: datetime | None = None
    items: list[OrderItemCreate] | None = Field(default=None, min_length=1)

    @field_validator("items")
    @classmethod
    def items_are_unique(
        cls, items: list[OrderItemCreate] | None
    ) -> list[OrderItemCreate] | None:
        if items is not None:
            _reject_duplicate_products(items)
        return items


class RiderShift(SQLModel, table=True):
    __tablename__ = "rider_shifts"

    shift_id: int | None = Field(default=None, primary_key=True)
    rider_id: int = Field(foreign_key="riders.rider_id")
    shift_date: date
    starts_at: time
    ends_at: time
    notes: str | None = Field(default=None, sa_type=Text)


ProductName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=2),
]


class ProductBase(SQLModel):
    name: ProductName = Field(sa_type=Text)
    category_id: int = Field(foreign_key="categories.category_id")
    supplier_id: int = Field(foreign_key="suppliers.supplier_id")
    unit_price: Decimal = Field(max_digits=10, decimal_places=2, gt=0)
    stock_quantity: int = Field(default=0, ge=0)
    is_discontinued: bool = False
    attributes: dict[str, Any] = Field(default_factory=dict, sa_type=JSONB)


class Product(ProductBase, table=True):
    __tablename__ = "products"
    __table_args__ = (
        Index(
            "products_sku_live_uq",
            "sku",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "products_category_live_idx",
            "category_id",
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    product_id: int | None = Field(default=None, primary_key=True)
    sku: str = Field(sa_type=Text)
    added_on: date = Field(default_factory=date.today)
    deleted_at: datetime | None = Field(default=None, sa_type=DateTime(timezone=True))


class ProductCreate(ProductBase):
    sku: str = Field(min_length=3)


class ProductUpdate(SQLModel):
    name: ProductName | None = None
    category_id: int | None = None
    supplier_id: int | None = None
    unit_price: Decimal | None = Field(
        default=None, max_digits=10, decimal_places=2, gt=0
    )
    stock_quantity: int | None = Field(default=None, ge=0)
    is_discontinued: bool | None = None
    attributes: dict[str, Any] | None = None


class ProductRead(ProductBase):
    product_id: int
    sku: str
    added_on: date
    deleted_at: datetime | None


class CategoryRead(SQLModel):
    category_id: int
    name: str
    image_url: str | None
    deleted_at: datetime | None

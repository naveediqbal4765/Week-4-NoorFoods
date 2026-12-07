from decimal import Decimal

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload
from sqlmodel import Session, col, select

from .models import (
    Category,
    CategoryCreate,
    City,
    Customer,
    DiscountCode,
    Order,
    OrderCreate,
    OrderItem,
    OrderItemCreate,
    OrderStatus,
    OrderUpdate,
    Product,
    ProductCreate,
    ProductUpdate,
    Rider,
    utc_now,
)


class InvalidOrderError(ValueError):
    """An order refers to a customer, rider, code or product that is not valid."""


class RestoreError(ValueError):
    """A restore or purge operation cannot be completed due to a conflict."""


def _live(column):
    """Return a filter condition for live (non-deleted) rows."""
    return column.is_(None)


# ---------- Categories ----------


def list_categories(session: Session, *, deleted: bool = False) -> list[Category]:
    if deleted:
        statement = (
            select(Category)
            .where(Category.deleted_at.isnot(None))
            .order_by(col(Category.deleted_at).desc())
        )
    else:
        statement = (
            select(Category)
            .where(_live(Category.deleted_at))
            .order_by(col(Category.category_id))
        )
    return list(session.exec(statement).all())


def get_category(
    session: Session, category_id: int, *, include_deleted: bool = False
) -> Category | None:
    if include_deleted:
        return session.get(Category, category_id)
    statement = select(Category).where(
        Category.category_id == category_id,
        _live(Category.deleted_at),
    )
    return session.exec(statement).first()


def create_category(session: Session, payload: CategoryCreate) -> Category:
    category = Category.model_validate(payload)
    session.add(category)
    session.commit()
    session.refresh(category)
    return category


def soft_delete_category(session: Session, category: Category) -> None:
    """Soft delete a category and all its live products with the same timestamp."""
    now = utc_now()
    category.deleted_at = now

    # Also soft-delete all live products in this category
    statement = select(Product).where(
        Product.category_id == category.category_id,
        _live(Product.deleted_at),
    )
    products = session.exec(statement).all()
    for product in products:
        product.deleted_at = now

    session.add(category)
    session.commit()


def restore_category(session: Session, category: Category) -> Category:
    """Restore a category and only products deleted at the same timestamp."""
    old_stamp = category.deleted_at
    if old_stamp is None:
        raise RestoreError("Category is not deleted.")

    category.deleted_at = None
    session.add(category)

    # Restore only products that were deleted at the same time as the category
    statement = select(Product).where(
        Product.category_id == category.category_id,
        Product.deleted_at == old_stamp,
    )
    products = session.exec(statement).all()
    for product in products:
        product.deleted_at = None
        session.add(product)

    session.commit()
    session.refresh(category)
    return category


def purge_category(session: Session, category: Category) -> None:
    """Permanently delete a category. Only works on soft-deleted rows."""
    if category.deleted_at is None:
        raise LookupError("Category is not deleted.")

    # Check if any products (deleted or not) still reference this category
    statement = select(Product).where(Product.category_id == category.category_id)
    if session.exec(statement).first() is not None:
        raise RestoreError(
            "Cannot purge category: products still reference it."
        )

    session.delete(category)
    session.commit()


# ---------- Products ----------


def list_products(
    session: Session,
    *,
    category_id: int | None = None,
    search: str | None = None,
    in_stock: bool | None = None,
    max_price: Decimal | None = None,
    limit: int = 20,
    offset: int = 0,
    deleted: bool = False,
) -> list[Product]:
    statement = select(Product)

    if deleted:
        statement = statement.where(Product.deleted_at.isnot(None))
    else:
        statement = statement.where(_live(Product.deleted_at))

    if category_id is not None:
        statement = statement.where(Product.category_id == category_id)
    if search is not None:
        statement = statement.where(col(Product.name).ilike(f"%{search}%"))
    if in_stock is True:
        statement = statement.where(Product.stock_quantity > 0)
    if in_stock is False:
        statement = statement.where(Product.stock_quantity == 0)
    if max_price is not None:
        statement = statement.where(Product.unit_price <= max_price)

    if deleted:
        statement = statement.order_by(col(Product.deleted_at).desc())
    else:
        statement = statement.order_by(col(Product.product_id))

    statement = statement.offset(offset).limit(limit)
    return list(session.exec(statement).all())


def get_product(
    session: Session, product_id: int, *, include_deleted: bool = False
) -> Product | None:
    if include_deleted:
        return session.get(Product, product_id)
    statement = select(Product).where(
        Product.product_id == product_id,
        _live(Product.deleted_at),
    )
    return session.exec(statement).first()


def create_product(session: Session, payload: ProductCreate) -> Product:
    product = Product.model_validate(payload)
    session.add(product)
    session.commit()
    session.refresh(product)
    return product


def update_product(
    session: Session, product: Product, payload: ProductUpdate
) -> Product:
    product.sqlmodel_update(payload.model_dump(exclude_unset=True))
    session.add(product)
    session.commit()
    session.refresh(product)
    return product


def delete_product(session: Session, product: Product) -> None:
    """Soft delete a product."""
    product.deleted_at = utc_now()
    session.add(product)
    session.commit()


def restore_product(session: Session, product: Product) -> Product:
    """Restore a soft-deleted product. Raises RestoreError if category is deleted."""
    if product.deleted_at is None:
        raise RestoreError("Product is not deleted.")

    # Check if the product's category is deleted
    category = session.get(Category, product.category_id)
    if category is not None and category.deleted_at is not None:
        raise RestoreError(
            "Cannot restore product: its category is deleted. "
            "Restore the category first."
        )

    product.deleted_at = None
    session.add(product)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise
    session.refresh(product)
    return product


def purge_product(session: Session, product: Product) -> None:
    """Permanently delete a product. Only works on soft-deleted rows."""
    if product.deleted_at is None:
        raise LookupError("Product is not deleted.")

    # Check if any order_items reference this product
    statement = select(OrderItem).where(OrderItem.product_id == product.product_id)
    if session.exec(statement).first() is not None:
        raise RestoreError(
            "Cannot purge product: order items still reference it."
        )

    session.delete(product)
    session.commit()


# ---------- Orders ----------


def list_orders(
    session: Session,
    *,
    customer_id: int | None = None,
    order_status: OrderStatus | None = None,
    city: str | None = None,
    limit: int = 20,
    offset: int = 0,
    deleted: bool = False,
) -> list[Order]:
    statement = select(Order).options(selectinload(Order.customer))  # type: ignore[arg-type]

    if deleted:
        statement = statement.where(Order.deleted_at.isnot(None))
    else:
        statement = statement.where(_live(Order.deleted_at))

    if customer_id is not None:
        statement = statement.where(Order.customer_id == customer_id)
    if order_status is not None:
        statement = statement.where(Order.status == order_status)
    if city is not None:
        statement = statement.join(Customer).join(City).where(City.name == city)

    if deleted:
        statement = statement.order_by(col(Order.deleted_at).desc())
    else:
        statement = statement.order_by(col(Order.order_id).desc())

    statement = statement.offset(offset).limit(limit)
    return list(session.exec(statement).all())


def get_order(
    session: Session, order_id: int, *, include_deleted: bool = False
) -> Order | None:
    statement = (
        select(Order)
        .options(
            selectinload(Order.customer),  # type: ignore[arg-type]
            selectinload(Order.items).selectinload(OrderItem.product),  # type: ignore[arg-type]
        )
        .where(Order.order_id == order_id)
    )
    if not include_deleted:
        statement = statement.where(_live(Order.deleted_at))
    return session.exec(statement).first()


def _check_references(
    session: Session,
    *,
    customer_id: int | None = None,
    rider_id: int | None = None,
    discount_code: str | None = None,
) -> None:
    if customer_id is not None and session.get(Customer, customer_id) is None:
        raise InvalidOrderError(f"Customer {customer_id} does not exist.")
    if rider_id is not None and session.get(Rider, rider_id) is None:
        raise InvalidOrderError(f"Rider {rider_id} does not exist.")
    if (
        discount_code is not None
        and session.get(DiscountCode, discount_code) is None
    ):
        raise InvalidOrderError(
            f"Discount code '{discount_code}' does not exist."
        )


def _resolve_items(
    session: Session,
    items: list[OrderItemCreate],
    existing_prices: dict[int, Decimal] | None = None,
) -> list[tuple[int, int, Decimal]]:
    """Return (product_id, quantity, unit_price) for each requested item.

    A product already in the order keeps the price it was ordered at.
    A new product is priced at its current unit_price.
    Rejects deleted products for NEW lines; allows for lines already in the order.
    """
    existing_prices = existing_prices or {}
    product_ids = [item.product_id for item in items]
    statement = select(Product).where(col(Product.product_id).in_(product_ids))
    products = {p.product_id: p for p in session.exec(statement).all()}

    resolved: list[tuple[int, int, Decimal]] = []
    for item in items:
        product = products.get(item.product_id)
        if product is None:
            raise InvalidOrderError(
                f"Product {item.product_id} does not exist."
            )
        if item.product_id in existing_prices:
            # Existing line - allow even if deleted
            unit_price = existing_prices[item.product_id]
        elif product.is_discontinued:
            raise InvalidOrderError(f"'{product.name}' is discontinued.")
        elif product.deleted_at is not None:
            raise InvalidOrderError(
                f"'{product.name}' has been deleted and cannot be added to new orders."
            )
        else:
            unit_price = product.unit_price
        resolved.append((item.product_id, item.quantity, unit_price))
    return resolved


def _load_order(session: Session, order_id: int) -> Order:
    order = get_order(session, order_id, include_deleted=True)
    if order is None:
        raise LookupError(f"Order {order_id} disappeared after saving.")
    return order


def create_order(session: Session, payload: OrderCreate) -> Order:
    _check_references(
        session,
        customer_id=payload.customer_id,
        rider_id=payload.rider_id,
        discount_code=payload.discount_code,
    )
    resolved = _resolve_items(session, payload.items)

    order = Order(
        customer_id=payload.customer_id,
        rider_id=payload.rider_id,
        discount_code=payload.discount_code,
        delivery_fee=payload.delivery_fee,
        status=payload.status,
    )
    if payload.status == OrderStatus.delivered:
        order.delivered_at = utc_now()
    session.add(order)
    session.flush()  # assigns order.order_id

    for product_id, quantity, unit_price in resolved:
        session.add(
            OrderItem(
                order_id=order.order_id,
                product_id=product_id,
                quantity=quantity,
                unit_price=unit_price,
            )
        )
    session.commit()
    assert order.order_id is not None
    return _load_order(session, order.order_id)


def update_order(
    session: Session, order: Order, payload: OrderUpdate
) -> Order:
    changes = payload.model_dump(exclude_unset=True)
    changes.pop("items", None)

    # These two columns can never be empty, so an explicit null is ignored.
    for column in ("status", "delivery_fee"):
        if changes.get(column) is None:
            changes.pop(column, None)

    _check_references(
        session,
        rider_id=changes.get("rider_id"),
        discount_code=changes.get("discount_code"),
    )

    if (
        changes.get("status") == OrderStatus.delivered
        and order.delivered_at is None
        and "delivered_at" not in changes
    ):
        changes["delivered_at"] = utc_now()

    if payload.items is not None:
        existing = {item.product_id: item for item in order.items}
        resolved = _resolve_items(
            session,
            payload.items,
            {pid: item.unit_price for pid, item in existing.items()},
        )
        wanted = {product_id: quantity for product_id, quantity, _ in resolved}

        for product_id, item in existing.items():
            if product_id not in wanted:
                session.delete(item)
        for product_id, quantity, unit_price in resolved:
            if product_id in existing:
                existing[product_id].quantity = quantity
            else:
                session.add(
                    OrderItem(
                        order_id=order.order_id,
                        product_id=product_id,
                        quantity=quantity,
                        unit_price=unit_price,
                    )
                )

    order.sqlmodel_update(changes)
    session.add(order)
    order_id = order.order_id
    session.commit()
    assert order_id is not None
    return _load_order(session, order_id)


def delete_order(session: Session, order: Order) -> None:
    """Soft delete an order. Does NOT delete order_items."""
    order.deleted_at = utc_now()
    session.add(order)
    session.commit()


def restore_order(session: Session, order: Order) -> Order:
    """Restore a soft-deleted order."""
    if order.deleted_at is None:
        raise RestoreError("Order is not deleted.")

    order.deleted_at = None
    session.add(order)
    session.commit()
    session.refresh(order)
    return order


def purge_order(session: Session, order: Order) -> None:
    """Permanently delete an order and its order_items. Only works on soft-deleted rows."""
    if order.deleted_at is None:
        raise LookupError("Order is not deleted.")

    # Delete order_items first
    for item in list(order.items):
        session.delete(item)
    session.delete(order)
    session.commit()
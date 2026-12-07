from typing import Any

from fastapi import APIRouter, HTTPException, Response, status

from .. import crud
from ..dependencies import SessionDep
from ..models import (
    OrderCreate,
    OrderDetail,
    OrderItemRead,
    OrderRead,
    OrderStatus,
    OrderUpdate,
)

router = APIRouter(prefix="/orders", tags=["orders"])


@router.get("", response_model=list[OrderRead])
def list_orders(
    session: SessionDep,
    customer_id: int | None = None,
    status: OrderStatus | None = None,
    city: str | None = None,
    limit: int = 20,
    offset: int = 0,
    deleted: bool = False,
) -> Any:
    return crud.list_orders(
        session,
        customer_id=customer_id,
        order_status=status,
        city=city,
        limit=limit,
        offset=offset,
        deleted=deleted,
    )


@router.get("/{order_id}", response_model=OrderDetail)
def get_order(order_id: int, session: SessionDep) -> Any:
    order = crud.get_order(session, order_id, include_deleted=True)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    return OrderDetail(
        order_id=order.order_id,
        customer_id=order.customer_id,
        customer_name=order.customer_name,
        status=order.status,
        ordered_at=order.ordered_at,
        delivered_at=order.delivered_at,
        delivery_fee=order.delivery_fee,
        rider_id=order.rider_id,
        discount_code=order.discount_code,
        deleted_at=order.deleted_at,
        items=[
            OrderItemRead(
                product_id=item.product_id,
                product_name=item.product_name,
                quantity=item.quantity,
                unit_price=item.unit_price,
                line_total=item.line_total,
            )
            for item in order.items
        ],
        items_total=order.items_total,
    )


@router.post(
    "",
    response_model=OrderDetail,
    status_code=status.HTTP_201_CREATED
)
def create_order(payload: OrderCreate, session: SessionDep) -> Any:
    order = crud.create_order(session, payload)
    return OrderDetail(
        order_id=order.order_id,
        customer_id=order.customer_id,
        customer_name=order.customer_name,
        status=order.status,
        ordered_at=order.ordered_at,
        delivered_at=order.delivered_at,
        delivery_fee=order.delivery_fee,
        rider_id=order.rider_id,
        discount_code=order.discount_code,
        deleted_at=order.deleted_at,
        items=[
            OrderItemRead(
                product_id=item.product_id,
                product_name=item.product_name,
                quantity=item.quantity,
                unit_price=item.unit_price,
                line_total=item.line_total,
            )
            for item in order.items
        ],
        items_total=order.items_total,
    )


@router.put("/{order_id}", response_model=OrderDetail)
def update_order(
    order_id: int,
    payload: OrderUpdate,
    session: SessionDep
) -> Any:
    order = crud.get_order(session, order_id)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    order = crud.update_order(session, order, payload)
    return OrderDetail(
        order_id=order.order_id,
        customer_id=order.customer_id,
        customer_name=order.customer_name,
        status=order.status,
        ordered_at=order.ordered_at,
        delivered_at=order.delivered_at,
        delivery_fee=order.delivery_fee,
        rider_id=order.rider_id,
        discount_code=order.discount_code,
        deleted_at=order.deleted_at,
        items=[
            OrderItemRead(
                product_id=item.product_id,
                product_name=item.product_name,
                quantity=item.quantity,
                unit_price=item.unit_price,
                line_total=item.line_total,
            )
            for item in order.items
        ],
        items_total=order.items_total,
    )


@router.delete("/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_order(order_id: int, session: SessionDep) -> Response:
    order = crud.get_order(session, order_id)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    crud.delete_order(session, order)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{order_id}/restore", response_model=OrderRead)
def restore_order(order_id: int, session: SessionDep) -> Any:
    order = crud.get_order(session, order_id, include_deleted=True)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    if order.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order is not deleted"
        )
    return crud.restore_order(session, order)


@router.delete("/{order_id}/purge", status_code=status.HTTP_204_NO_CONTENT)
def purge_order(order_id: int, session: SessionDep) -> Response:
    order = crud.get_order(session, order_id, include_deleted=True)
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order not found"
        )
    if order.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Order is not deleted"
        )
    crud.purge_order(session, order)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
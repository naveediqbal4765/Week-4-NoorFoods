from decimal import Decimal
from typing import Any

from fastapi import APIRouter, HTTPException, Response, status

from .. import crud
from ..dependencies import SessionDep
from ..models import ProductCreate, ProductRead, ProductUpdate

router = APIRouter(prefix="/products", tags=["products"])


@router.get("", response_model=list[ProductRead])
def list_products(
    session: SessionDep,
    category_id: int | None = None,
    search: str | None = None,
    in_stock: bool | None = None,
    max_price: Decimal | None = None,
    limit: int = 20,
    offset: int = 0,
    deleted: bool = False,
) -> Any:
    return crud.list_products(
        session,
        category_id=category_id,
        search=search,
        in_stock=in_stock,
        max_price=max_price,
        limit=limit,
        offset=offset,
        deleted=deleted,
    )


@router.get("/{product_id}", response_model=ProductRead)
def get_product(product_id: int, session: SessionDep) -> Any:
    product = crud.get_product(session, product_id, include_deleted=True)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found"
        )
    return product


@router.post(
    "",
    response_model=ProductRead,
    status_code=status.HTTP_201_CREATED
)
def create_product(payload: ProductCreate, session: SessionDep) -> Any:
    return crud.create_product(session, payload)


@router.put("/{product_id}", response_model=ProductRead)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    session: SessionDep
) -> Any:
    product = crud.get_product(session, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found"
        )
    return crud.update_product(session, product, payload)


@router.delete("/{product_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_product(product_id: int, session: SessionDep) -> Response:
    product = crud.get_product(session, product_id)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found"
        )
    crud.delete_product(session, product)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{product_id}/restore", response_model=ProductRead)
def restore_product(product_id: int, session: SessionDep) -> Any:
    product = crud.get_product(session, product_id, include_deleted=True)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found"
        )
    if product.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product is not deleted"
        )
    return crud.restore_product(session, product)


@router.delete("/{product_id}/purge", status_code=status.HTTP_204_NO_CONTENT)
def purge_product(product_id: int, session: SessionDep) -> Response:
    product = crud.get_product(session, product_id, include_deleted=True)
    if product is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product not found"
        )
    if product.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Product is not deleted"
        )
    crud.purge_product(session, product)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
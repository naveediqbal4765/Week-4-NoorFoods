from typing import Any

from fastapi import APIRouter, HTTPException, Response, status

from .. import crud
from ..dependencies import SessionDep
from ..models import Category, CategoryCreate, CategoryRead

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryRead])
def list_categories(session: SessionDep, deleted: bool = False) -> Any:
    return crud.list_categories(session, deleted=deleted)


@router.get("/{category_id}", response_model=CategoryRead)
def get_category(category_id: int, session: SessionDep) -> Any:
    category = crud.get_category(session, category_id, include_deleted=True)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found"
        )
    return category


@router.post(
    "",
    response_model=CategoryRead,
    status_code=status.HTTP_201_CREATED
)
def create_category(
    payload: CategoryCreate,
    session: SessionDep
) -> Any:
    return crud.create_category(session, payload)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: int, session: SessionDep) -> Response:
    category = crud.get_category(session, category_id)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found"
        )
    crud.soft_delete_category(session, category)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{category_id}/restore", response_model=CategoryRead)
def restore_category(category_id: int, session: SessionDep) -> Any:
    category = crud.get_category(session, category_id, include_deleted=True)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found"
        )
    if category.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category is not deleted"
        )
    return crud.restore_category(session, category)


@router.delete("/{category_id}/purge", status_code=status.HTTP_204_NO_CONTENT)
def purge_category(category_id: int, session: SessionDep) -> Response:
    category = crud.get_category(session, category_id, include_deleted=True)
    if category is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category not found"
        )
    if category.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Category is not deleted"
        )
    crud.purge_category(session, category)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
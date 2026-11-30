from dataclasses import dataclass

import pytest
from fastapi import HTTPException

from app.routines.ordering import reorder_items


@dataclass
class Item:
    id: int
    position: int


def test_reorder_assigns_consecutive_positions():
    items = [Item(1, 7), Item(2, 7)]
    assert reorder_items(items, [2, 1]) == [Item(2, 0), Item(1, 1)]


@pytest.mark.parametrize(("ids", "code"), [([1], 422), ([1, 1], 422), ([1, 9], 404)])
def test_invalid_order_does_not_change_positions(ids, code):
    items = [Item(1, 0), Item(2, 1)]
    with pytest.raises(HTTPException) as error:
        reorder_items(items, ids)
    assert error.value.status_code == code
    assert items == [Item(1, 0), Item(2, 1)]

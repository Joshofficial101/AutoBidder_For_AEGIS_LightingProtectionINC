from pydantic import BaseModel
from typing import Optional

class PriceItem(BaseModel):
    code: str
    name: str
    material_type: Optional[str] = None
    unit: Optional[str] = None
    unit_price: float
    labor_rate: Optional[float] = None
    list_price: Optional[float] = None
    sell_price: Optional[float] = None
    net_price: Optional[float] = None
    cost_price: Optional[float] = None
    total_price: Optional[float] = None
    price_source: Optional[str] = None
    package_quantity: Optional[float] = None
    price_basis_quantity: Optional[float] = None
    category: Optional[str] = None
    manufacturer: Optional[str] = None
    currency: Optional[str] = None
    source_sheet: Optional[str] = None
    source_row: Optional[int] = None
    mapping_confidence: Optional[float] = None

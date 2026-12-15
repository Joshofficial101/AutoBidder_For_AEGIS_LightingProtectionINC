"""Adaptive pricing-catalog importer for varied vendor workbook layouts."""

from __future__ import annotations

from pathlib import Path
import csv
import math
import re
from typing import Any, Dict, List, Optional, Sequence, Tuple

import openpyxl
import pandas as pd

from src.models.items import PriceItem


PRICE_POLICIES = {"auto", "sell", "list", "net", "cost"}
PRICE_FIELDS = ("sell_price", "list_price", "net_price", "cost_price", "total_price")

ALIASES: Dict[str, Sequence[str]] = {
    "code": (
        "part number", "part no", "part #", "part", "sku", "item number", "item no",
        "item code", "product code", "catalog number", "catalog no", "model number",
        "stock number", "stock no", "vendor item", "product id", "material code",
    ),
    "name": (
        "product description", "item description", "material description", "description",
        "product name", "item name", "material name", "product", "details", "name",
    ),
    "material_type": ("material type", "material", "finish material"),
    "category": ("product category", "product class", "item category", "category", "class", "type"),
    "manufacturer": ("manufacturer", "brand", "vendor", "supplier", "make"),
    "unit": ("unit of measure", "pricing unit", "price unit", "uom", "unit", "per", "measure"),
    "package_quantity": (
        "standard packaging qty", "standard package qty", "package quantity", "pack quantity",
        "case quantity", "case pack", "pack qty", "case qty", "units per case", "carton qty",
    ),
    "quantity": ("order quantity", "line quantity", "quantity", "qty"),
    "list_price": ("list unit price", "list price", "msrp", "retail price", "catalog price", "rrp"),
    "sell_price": (
        "customer unit price", "selling unit price", "sell price", "selling price", "customer price",
        "charge price", "charged price", "price each", "each price", "unit price", "sales price", "price",
    ),
    "net_price": ("net unit price", "net price", "net cost", "dealer net"),
    "cost_price": (
        "our unit cost", "purchase unit cost", "material unit cost", "dealer cost", "purchase cost",
        "wholesale cost", "buy price", "our cost", "unit cost", "material cost", "cost each", "cost",
    ),
    "total_price": (
        "extended material cost", "extended cost", "total material cost", "line total", "total cost",
        "extended price", "total price", "amount",
    ),
    "labor_rate": ("labor rate", "labor cost", "labor each", "install rate", "installation cost", "labor"),
    "currency": ("currency code", "currency", "curr"),
}

NEGATIVE_PRICE_TERMS = {
    "upc", "barcode", "weight", "qty", "quantity", "pack", "case", "percent", "percentage",
    "discount", "margin", "date", "year", "lead", "length", "width", "height",
}


def _normalize(value: Any) -> str:
    if value is None or (isinstance(value, float) and math.isnan(value)):
        return ""
    text = str(value).strip().lower().replace("&", " and ")
    text = re.sub(r"[_\-\/\\]+", " ", text)
    text = re.sub(r"[^a-z0-9#% ]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def _clean_text(value: Any) -> str:
    if value is None or pd.isna(value):
        return ""
    value = str(value).strip()
    return "" if value.lower() in {"nan", "none", "null", "n/a", "na"} else value


def _parse_number(value: Any) -> Optional[float]:
    if value is None or pd.isna(value):
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        number = float(value)
        return number if math.isfinite(number) else None
    text = str(value).strip()
    if not text or text.lower() in {"nan", "none", "null", "n/a", "na", "contact factory", "call"}:
        return None
    negative = text.startswith("(") and text.endswith(")")
    text = re.sub(r"(?i)(usd|cad|eur|gbp)", "", text)
    text = text.replace("$", "").replace("€", "").replace("£", "").replace(",", "").strip()
    text = text[:-1] if text.endswith("%") else text
    if negative:
        text = "-" + text[1:-1]
    try:
        number = float(text)
        return number if math.isfinite(number) else None
    except (TypeError, ValueError):
        return None


def _alias_score(header: str, alias: str) -> float:
    header_n, alias_n = _normalize(header), _normalize(alias)
    if not header_n or not alias_n:
        return 0.0
    if header_n == alias_n:
        return 1.0
    if alias_n in header_n:
        return 0.88 if len(alias_n) >= 4 else 0.72
    h_tokens, a_tokens = set(header_n.split()), set(alias_n.split())
    overlap = len(h_tokens & a_tokens)
    return (overlap / len(a_tokens)) * 0.75 if overlap else 0.0


def _best_semantic(header: str) -> Tuple[Optional[str], float]:
    best_field, best_score, best_alias_length = None, 0.0, 0
    for field, aliases in ALIASES.items():
        for alias in aliases:
            score = _alias_score(header, alias)
            if field in PRICE_FIELDS and any(term in _normalize(header).split() for term in NEGATIVE_PRICE_TERMS):
                score *= 0.12
            alias_length = len(_normalize(alias))
            if score > best_score or (score == best_score and alias_length > best_alias_length):
                best_field, best_score, best_alias_length = field, score, alias_length
    return best_field, best_score


def _combine_headers(rows: Sequence[Sequence[Any]]) -> List[str]:
    width = max((len(row) for row in rows), default=0)
    headers: List[str] = []
    for column in range(width):
        parts: List[str] = []
        for row in rows:
            value = _clean_text(row[column] if column < len(row) else "")
            if value and (not parts or _normalize(value) != _normalize(parts[-1])):
                parts.append(value)
        headers.append(" ".join(parts).strip() or f"column_{column + 1}")
    return headers


def _header_score(headers: Sequence[str]) -> float:
    matches = [_best_semantic(header) for header in headers]
    fields = {field for field, score in matches if field and score >= 0.55}
    score = sum(value for _field, value in matches if value >= 0.55)
    score += 3.0 if fields & {"code", "name"} else 0.0
    score += 4.0 if fields & set(PRICE_FIELDS) else 0.0
    score += 1.0 if "unit" in fields else 0.0
    return score + min(len(fields), 8) * 0.25


def _detect_header(rows: Sequence[Sequence[Any]], limit: int = 60) -> Tuple[int, int, List[str], float]:
    best = (0, 1, _combine_headers(rows[:1]), -1.0)
    for start in range(min(limit, len(rows))):
        single_headers = _combine_headers(rows[start : start + 1])
        single_score = _header_score(single_headers)
        if single_score > best[3]:
            best = (start, 1, single_headers, single_score)
        if start + 2 <= len(rows):
            combined_headers = _combine_headers(rows[start : start + 2])
            combined_score = _header_score(combined_headers)
            # A second header row must add substantial semantic information.
            # Otherwise it is normally the first product row (prices, UPCs, URLs).
            if combined_score >= single_score + 3.0 and combined_score > best[3]:
                best = (start, 2, combined_headers, combined_score)
    return best


def _read_excel_rows(path: Path, sheet: str) -> List[List[Any]]:
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        return [list(row) for row in wb[sheet].iter_rows(values_only=True)]
    finally:
        wb.close()


def _read_delimited_rows(path: Path) -> List[List[Any]]:
    last_error: Optional[Exception] = None
    for encoding in ("utf-8-sig", "utf-8", "cp1252"):
        try:
            text = path.read_text(encoding=encoding)
            if path.suffix.lower() == ".tsv":
                delimiter = "\t"
            else:
                lines = [line for line in text.splitlines()[:80] if line.strip()]
                delimiter = max(
                    (",", ";", "\t", "|"),
                    key=lambda candidate: (
                        max((line.count(candidate) for line in lines), default=0),
                        sum(line.count(candidate) > 0 for line in lines),
                    ),
                )
            return [list(row) for row in csv.reader(text.splitlines(), delimiter=delimiter)]
        except Exception as exc:
            last_error = exc
    raise ValueError(f"Unable to read delimited pricing file: {last_error}")


def _map_columns(
    headers: Sequence[str], sample_rows: Sequence[Sequence[Any]], overrides: Optional[Dict[str, str]]
) -> Tuple[Dict[str, int], Dict[str, float]]:
    mapping: Dict[str, int] = {}
    confidence: Dict[str, float] = {}
    normalized_headers = [_normalize(header) for header in headers]
    for field, requested_header in (overrides or {}).items():
        if field in ALIASES and _normalize(requested_header) in normalized_headers:
            mapping[field] = normalized_headers.index(_normalize(requested_header))
            confidence[field] = 1.0
    candidates: List[Tuple[float, str, int]] = []
    for index, header in enumerate(headers):
        field, score = _best_semantic(header)
        if field and score >= 0.55:
            candidates.append((score, field, index))
    for score, field, index in sorted(candidates, reverse=True):
        if field not in mapping and index not in mapping.values():
            mapping[field], confidence[field] = index, score

    padded = [list(row) + [None] * max(0, len(headers) - len(row)) for row in sample_rows]
    columns = list(zip(*padded)) if padded else []
    if "name" not in mapping:
        scored: List[Tuple[float, int]] = []
        for index, values in enumerate(columns):
            strings = [_clean_text(value) for value in values if _clean_text(value)]
            if strings:
                numeric_ratio = sum(_parse_number(value) is not None for value in strings) / len(strings)
                avg_len = sum(len(value) for value in strings) / len(strings)
                scored.append(((1 - numeric_ratio) * min(avg_len / 28.0, 1.0), index))
        if scored and max(scored)[0] >= 0.45:
            score, index = max(scored)
            mapping["name"], confidence["name"] = index, min(score, 0.65)
    if "code" not in mapping:
        for index, values in enumerate(columns):
            if index in mapping.values():
                continue
            strings = [_clean_text(value) for value in values if _clean_text(value)]
            if len(strings) >= 3:
                short_ratio = sum(len(value) <= 32 for value in strings) / len(strings)
                unique_ratio = len(set(strings)) / len(strings)
                if short_ratio > 0.8 and unique_ratio > 0.7:
                    mapping["code"], confidence["code"] = index, 0.45
                    break
    return mapping, confidence


def _cell(row: Sequence[Any], mapping: Dict[str, int], field: str) -> Any:
    index = mapping.get(field)
    return row[index] if index is not None and index < len(row) else None


def _basis_quantity(unit_value: str, package_quantity: Optional[float]) -> float:
    normalized = _normalize(unit_value)
    if re.search(r"\b(100|hundred|c)\b", normalized):
        return 100.0
    if re.search(r"\b(1000|thousand|m)\b", normalized):
        return 1000.0
    if any(token in normalized.split() for token in ("case", "pack", "box", "carton")) and package_quantity and package_quantity > 0:
        return package_quantity
    return 1.0


def _choose_price(prices: Dict[str, Optional[float]], policy: str) -> Tuple[Optional[float], Optional[str]]:
    orders = {
        "auto": ("sell_price", "list_price", "net_price", "cost_price", "total_price"),
        "sell": ("sell_price", "list_price", "net_price", "cost_price", "total_price"),
        "list": ("list_price", "sell_price", "net_price", "cost_price", "total_price"),
        "net": ("net_price", "cost_price", "sell_price", "list_price", "total_price"),
        "cost": ("cost_price", "net_price", "sell_price", "list_price", "total_price"),
    }
    for field in orders[policy]:
        value = prices.get(field)
        if value is not None and value > 0:
            return value, field
    return None, None


def _sheet_items(
    rows: Sequence[Sequence[Any]], sheet_name: str, price_policy: str, overrides: Optional[Dict[str, str]]
) -> Tuple[List[PriceItem], Dict[str, Any]]:
    header_row, header_depth, headers, header_score = _detect_header(rows)
    data_rows = rows[header_row + header_depth :]
    mapping, field_confidence = _map_columns(headers, data_rows[:100], overrides)
    warnings: List[str] = []
    if not ({"name", "code"} & mapping.keys()):
        warnings.append("No item code or description column could be identified.")
    if not (set(PRICE_FIELDS) & mapping.keys()):
        warnings.append("No semantically labeled price or total column could be identified.")
    items: List[PriceItem] = []
    skipped_no_price = skipped_no_identity = 0
    coverage = {field: 0 for field in PRICE_FIELDS}
    chosen = {field: 0 for field in PRICE_FIELDS}
    for row_number, row in enumerate(data_rows, start=header_row + header_depth + 1):
        name, code = _clean_text(_cell(row, mapping, "name")), _clean_text(_cell(row, mapping, "code"))
        if not name and not code:
            skipped_no_identity += 1
            continue
        quantity = _parse_number(_cell(row, mapping, "quantity"))
        package_quantity = _parse_number(_cell(row, mapping, "package_quantity"))
        unit = _clean_text(_cell(row, mapping, "unit"))
        basis = _basis_quantity(unit, package_quantity)
        prices = {field: _parse_number(_cell(row, mapping, field)) for field in PRICE_FIELDS}
        if prices["total_price"] and not any(prices[field] for field in PRICE_FIELDS[:-1]) and quantity and quantity > 0:
            prices["total_price"] = prices["total_price"] / quantity
        for field, value in tuple(prices.items()):
            if value is not None and value > 0:
                coverage[field] += 1
                if field != "total_price" and basis > 1:
                    prices[field] = value / basis
        effective, source = _choose_price(prices, price_policy)
        if effective is None or source is None:
            skipped_no_price += 1
            continue
        chosen[source] += 1
        scores = [field_confidence.get(field, 0.0) for field in ("name", "code", source) if field in mapping]
        row_confidence = sum(scores) / len(scores) if scores else 0.0
        items.append(PriceItem(
            code=code or f"{_normalize(sheet_name).upper().replace(' ', '-') or 'ITEM'}-{row_number}",
            name=name or code, material_type=_clean_text(_cell(row, mapping, "material_type")) or None,
            category=_clean_text(_cell(row, mapping, "category")) or None,
            manufacturer=_clean_text(_cell(row, mapping, "manufacturer")) or None,
            unit=unit or None, unit_price=effective,
            labor_rate=_parse_number(_cell(row, mapping, "labor_rate")),
            list_price=prices["list_price"], sell_price=prices["sell_price"],
            net_price=prices["net_price"], cost_price=prices["cost_price"], total_price=prices["total_price"],
            price_source=source, package_quantity=package_quantity, price_basis_quantity=basis,
            currency=_clean_text(_cell(row, mapping, "currency")) or None,
            source_sheet=sheet_name, source_row=row_number, mapping_confidence=round(row_confidence, 3),
        ))
    average = sum(item.mapping_confidence or 0 for item in items) / len(items) if items else 0.0
    return items, {
        "sheet": sheet_name, "header_row": header_row + 1, "header_depth": header_depth,
        "header_score": round(header_score, 3),
        "mapped_columns": {field: headers[index] for field, index in mapping.items()},
        "field_confidence": {field: round(score, 3) for field, score in field_confidence.items()},
        "items_imported": len(items), "price_coverage": coverage, "effective_price_sources": chosen,
        "average_confidence": round(average, 3), "rows_skipped_no_price": skipped_no_price,
        "rows_skipped_no_identity": skipped_no_identity, "warnings": warnings,
    }


def load_pricing_catalog(
    path: Path, sheet_name: Optional[str] = None, try_all_sheets: bool = True,
    price_policy: str = "auto", column_overrides: Optional[Dict[str, str]] = None,
) -> Tuple[List[PriceItem], Dict[str, Any]]:
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Pricing file not found: {path}")
    policy = _normalize(price_policy) or "auto"
    if policy not in PRICE_POLICIES:
        raise ValueError(f"Unsupported price policy '{price_policy}'. Choose auto, sell, list, net, or cost.")
    suffix = path.suffix.lower()
    requested_missing = False
    if suffix in {".csv", ".tsv"}:
        sheet_names = [path.stem]
        rows_by_sheet = {path.stem: _read_delimited_rows(path)}
    elif suffix in {".xlsx", ".xlsm"}:
        wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        available = list(wb.sheetnames)
        wb.close()
        if sheet_name:
            resolved = next((name for name in available if name.strip().lower() == sheet_name.strip().lower()), None)
            requested_missing = resolved is None
            sheet_names = [resolved] if resolved else (available if try_all_sheets else [])
        else:
            sheet_names = available if try_all_sheets else available[:1]
        rows_by_sheet = {name: _read_excel_rows(path, name) for name in sheet_names}
    elif suffix == ".xls":
        workbook = pd.ExcelFile(path)
        available = workbook.sheet_names
        if sheet_name:
            resolved = next((name for name in available if name.strip().lower() == sheet_name.strip().lower()), None)
            requested_missing = resolved is None
            sheet_names = [resolved] if resolved else (available if try_all_sheets else [])
        else:
            sheet_names = available if try_all_sheets else available[:1]
        rows_by_sheet = {
            name: pd.read_excel(path, sheet_name=name, header=None, dtype=object).where(lambda x: pd.notna(x), None).values.tolist()
            for name in sheet_names
        }
    else:
        raise ValueError("Pricing file must be .xlsx, .xlsm, .xls, .csv, or .tsv.")
    reports, all_items = [], []
    for current_sheet in sheet_names:
        items, report = _sheet_items(rows_by_sheet[current_sheet], current_sheet, policy, column_overrides)
        reports.append(report)
        all_items.extend(items)
    unique: Dict[str, PriceItem] = {}
    for item in all_items:
        key = _normalize(item.code) or f"{_normalize(item.name)}|{item.unit_price}"
        unique.setdefault(key, item)
    all_items = list(unique.values())
    if not all_items:
        details = "; ".join(f"{r['sheet']}: {', '.join(r['warnings']) or 'no priced item rows'}" for r in reports)
        raise ValueError(
            f"Could not identify priced materials in {path.name}. {details}. "
            "Use clear headers such as Description plus List Price, Customer Price, Net Price, or Unit Cost."
        )
    coverage = {field: sum(report["price_coverage"][field] for report in reports) for field in PRICE_FIELDS}
    sources = {field: sum(report["effective_price_sources"][field] for report in reports) for field in PRICE_FIELDS}
    warnings = [warning for report in reports for warning in report["warnings"]]
    if requested_missing:
        warnings.insert(0, f"Requested sheet '{sheet_name}' was not found; compatible sheets were analyzed instead.")
    confidence = sum(item.mapping_confidence or 0 for item in all_items) / len(all_items)
    return all_items, {
        "file_name": path.name, "price_policy": policy, "items_imported": len(all_items),
        "sheets_analyzed": len(reports), "sheets_used": [r["sheet"] for r in reports if r["items_imported"]],
        "price_coverage": coverage, "effective_price_sources": sources, "confidence": round(confidence, 3),
        "warnings": warnings, "sheet_details": reports,
    }


def load_pricing_from_excel(
    path: Path, sheet_name: Optional[str] = None, try_all_sheets: bool = True,
    price_policy: str = "auto", column_overrides: Optional[Dict[str, str]] = None,
    return_report: bool = False,
) -> Any:
    """Backward-compatible entry point; now accepts Excel and delimited files."""
    items, report = load_pricing_catalog(path, sheet_name, try_all_sheets, price_policy, column_overrides)
    return (items, report) if return_report else items

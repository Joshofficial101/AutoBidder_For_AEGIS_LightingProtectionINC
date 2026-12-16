from pathlib import Path
import math
import hashlib
import json
import sys
from typing import Any, Dict, List

# Ensure existing src package can be imported
ROOT = Path(__file__).resolve().parents[3]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.adapters.excel_loader import load_pricing_from_excel
from src.calculator.bid_calc import BidCalculator
from src.database.bid_repository import BidRepository
from src.database.db_connector import DBConnector
from src.database.job_repository import JobRepository
from src.exporters.excel_export import ExcelBidExporter
from src.exporters.pdf_export import PDFSubmittalExporter
from app.file_limits import assert_excel_file_within_limit


def _stringify_autosave_value(value: Any, default: str = "") -> str:
    if value is None:
        return default
    if isinstance(value, bool):
        return "true" if value else "false"
    return str(value)


def _normalize_autosave_payload(payload: Any) -> Dict[str, Any] | None:
    if not isinstance(payload, dict):
        return None

    form_data = payload.get("form_data")
    summary = payload.get("summary")
    if isinstance(form_data, dict) and isinstance(summary, dict):
        return {
            "form_data": dict(form_data),
            "summary": dict(summary),
        }

    project_data = payload.get("project_data") if isinstance(payload.get("project_data"), dict) else {}
    file_paths = payload.get("file_paths") if isinstance(payload.get("file_paths"), dict) else {}
    workers = payload.get("workers") if isinstance(payload.get("workers"), list) else []

    if not project_data and not file_paths and not workers:
        return None

    normalized_workers: List[Dict[str, str]] = []
    for worker in workers:
        if not isinstance(worker, dict):
            continue
        normalized_workers.append(
            {
                "name": _stringify_autosave_value(worker.get("name")),
                "wage_per_hour": _stringify_autosave_value(worker.get("wage_per_hour")),
                "hours": _stringify_autosave_value(worker.get("hours")),
            }
        )

    project_name = _stringify_autosave_value(project_data.get("project_name")).strip()
    perimeter_ft = project_data.get("perimeter_ft")
    normalized_form_data = {
        "project_name": project_name,
        "pricing_path": _stringify_autosave_value(file_paths.get("excel")),
        "pricing_sheet": "",
        "building_height": _stringify_autosave_value(project_data.get("building_height_ft")),
        "roof_area": _stringify_autosave_value(project_data.get("roof_area_sqft")),
        "perimeter": _stringify_autosave_value(perimeter_ft),
        "roof_length": _stringify_autosave_value(project_data.get("length_ft")),
        "roof_width": _stringify_autosave_value(project_data.get("width_ft")),
        "num_corners": _stringify_autosave_value(project_data.get("num_corners"), "4"),
        "preferred_material": _stringify_autosave_value(project_data.get("preferred_material"), "copper") or "copper",
        "selected_profile_id": "",
        "selected_worker_preset_id": "",
        "selected_saved_worker_id": "",
        "workers": normalized_workers,
        "has_manual_perimeter_override": perimeter_ft not in (None, ""),
    }
    return {
        "form_data": normalized_form_data,
        "summary": {
            "project_name": project_name or "Untitled Project",
        },
    }


def _apply_worker_labor_costs(bid, workers: List[Dict[str, Any]]) -> None:
    if not workers:
        return

    total_project_labor_cost = sum((w.get("hours", 0) * w.get("wage_per_hour", 0)) for w in workers)

    if bid.subtotal_material > 0:
        for section in bid.sections:
            section_ratio = section.total_material / bid.subtotal_material
            section_labor = total_project_labor_cost * section_ratio
            if section.line_items:
                labor_per_item = section_labor / len(section.line_items)
                for line_item in section.line_items:
                    line_item.labor_cost = labor_per_item
    else:
        total_items = sum(len(s.line_items) for s in bid.sections)
        if total_items > 0:
            labor_per_item = total_project_labor_cost / total_items
            for section in bid.sections:
                for line_item in section.line_items:
                    line_item.labor_cost = labor_per_item


def _build_calculation_breakdown(
    bid,
    custom_adjustment_entries: List[Dict[str, Any]],
    custom_adjustments_total: float,
    final_amount_before_floor_rounding: float,
    minimum_bid_amount: float,
    rounding_mode: str,
    rounding_increment: float,
    minimum_floor_adjustment: float,
    rounding_adjustment: float,
    final_bid_amount: float,
) -> Dict[str, Any]:
    material_markup_amount = bid.subtotal_material * (bid.material_markup_pct / 100.0)
    labor_markup_amount = bid.subtotal_labor * (bid.labor_markup_pct / 100.0)
    overhead_amount = bid.subtotal * (bid.overhead_pct / 100.0)
    profit_amount = bid.subtotal * (bid.profit_pct / 100.0)

    line_items = [
        {"key": "material_subtotal", "label": "Material Subtotal", "amount": round(bid.subtotal_material, 2)},
        {"key": "shipping", "label": "Shipping", "amount": round(bid.shipping_amount, 2)},
        {"key": "material_tax", "label": "Use Tax", "amount": round(bid.material_tax, 2)},
        {"key": "labor_subtotal", "label": "Labor Subtotal", "amount": round(bid.subtotal_labor, 2)},
        {"key": "subtotal", "label": "Subtotal", "amount": round(bid.subtotal, 2)},
        {"key": "material_markup", "label": "Material Markup", "amount": round(material_markup_amount, 2)},
        {"key": "labor_markup", "label": "Labor Markup", "amount": round(labor_markup_amount, 2)},
        {"key": "total_with_markup", "label": "Total With Markup", "amount": round(bid.total_with_markup, 2)},
        {"key": "overhead", "label": "Overhead", "amount": round(overhead_amount, 2)},
        {"key": "profit", "label": "Profit", "amount": round(profit_amount, 2)},
        {"key": "commission", "label": "Commission", "amount": round(bid.commission_amount, 2)},
        {"key": "tools_rental", "label": "Tools & Rental", "amount": round(bid.tools_rental_cost, 2)},
    ]

    for index, entry in enumerate(custom_adjustment_entries):
        line_items.append(
            {
                "key": f"custom_adjustment_{index + 1}",
                "label": f"Custom: {entry['name']}",
                "amount": round(float(entry["applied_amount"]), 2),
            }
        )

    if minimum_floor_adjustment > 0:
        line_items.append(
            {
                "key": "minimum_floor_adjustment",
                "label": "Minimum Bid Floor Adjustment",
                "amount": round(minimum_floor_adjustment, 2),
            }
        )
    if rounding_adjustment != 0:
        line_items.append(
            {
                "key": "rounding_adjustment",
                "label": "Rounding Adjustment",
                "amount": round(rounding_adjustment, 2),
            }
        )

    return {
        "currency": "USD",
        "line_items": line_items,
        "custom_adjustments": custom_adjustment_entries,
        "inputs": {
            "material_markup_pct": round(bid.material_markup_pct, 4),
            "labor_markup_pct": round(bid.labor_markup_pct, 4),
            "overhead_pct": round(bid.overhead_pct, 4),
            "profit_pct": round(bid.profit_pct, 4),
            "commission_amount": round(bid.commission_amount, 2),
            "tools_rental_amount": round(bid.tools_rental_amount, 4),
            "tools_rental_type": bid.tools_rental_type,
            "shipping_amount": round(bid.shipping_amount, 2),
            "use_tax_pct": round(bid.use_tax_pct, 4),
            "minimum_bid_amount": round(minimum_bid_amount, 2),
            "rounding_mode": rounding_mode,
            "rounding_increment": round(rounding_increment, 2),
        },
        "totals": {
            "subtotal": round(bid.subtotal, 2),
            "total_with_markup": round(bid.total_with_markup, 2),
            "base_final_before_custom": round(bid.final_bid_amount, 2),
            "custom_adjustments_total": round(custom_adjustments_total, 2),
            "final_before_floor_rounding": round(final_amount_before_floor_rounding, 2),
            "minimum_floor_adjustment": round(minimum_floor_adjustment, 2),
            "rounding_adjustment": round(rounding_adjustment, 2),
            "final_bid_amount": round(final_bid_amount, 2),
        },
    }


def _build_bid_from_payload(payload: Dict[str, Any]):
    pricing_file_path = payload.get("pricing_file_path")
    pricing_sheet = payload.get("pricing_sheet")
    pricing_policy = payload.get("pricing_policy") or "auto"
    pricing_column_overrides = payload.get("pricing_column_overrides") or {}
    compliance_code = payload.get("compliance_code") or "DUAL"
    project_data = dict(payload.get("project_data") or {})
    workers = [dict(w) for w in payload.get("workers") or []]

    if not pricing_file_path:
        raise ValueError("pricing_file_path is required")

    path_obj = Path(pricing_file_path)
    if not path_obj.exists():
        raise ValueError("pricing_file_path does not exist")
    assert_excel_file_within_limit(path_obj)

    if not project_data.get("project_name"):
        project_data["project_name"] = "Lightning Protection Project"
    def positive(field, label):
        raw = project_data.get(field)
        try:
            value = float(raw) if not isinstance(raw, bool) else 0.0
        except (ValueError, TypeError, OverflowError):
            value = 0.0
        if not math.isfinite(value) or value <= 0:
            raise ValueError(f"Enter a positive {label}.")
        project_data[field] = value
        return value

    positive("building_height_ft", "building height")
    positive("roof_area_sqft", "roof area")
    if project_data.get("perimeter_ft") is None:
        project_data["perimeter_ft"] = 2 * (positive("length_ft", "roof length") +
                                             positive("width_ft", "roof width"))
    positive("perimeter_ft", "roof perimeter")
    corners = positive("num_corners", "roof corner count")
    if not corners.is_integer():
        raise ValueError("Roof corner count must be a whole number.")
    project_data["num_corners"] = int(corners)

    try:
        price_catalog, pricing_import = load_pricing_from_excel(
            path_obj,
            sheet_name=pricing_sheet,
            price_policy=pricing_policy,
            column_overrides=pricing_column_overrides,
            return_report=True,
        )
    except Exception as exc:
        raise ValueError(f"pricing_sheet invalid or unreadable: {exc}")

    calculator = BidCalculator(price_catalog, compliance_code=compliance_code)
    bid = calculator.calculate_bid(project_data)
    _apply_worker_labor_costs(bid, workers)
    return bid, workers, compliance_code, project_data, pricing_import


def _snapshot(bid, workers, compliance_code, project_data):
    return {
        "bid": bid.model_dump(mode="json"),
        "workers": workers,
        "compliance_code": compliance_code,
        "project_data": project_data,
        "settings": bid.model_dump(mode="json", exclude={"sections"}),
    }


def _quote_digest(snapshot):
    return hashlib.sha256(json.dumps(snapshot, sort_keys=True).encode()).hexdigest()


def _require_complete_quote(bid):
    if bid.missing_materials:
        raise ValueError("Add prices for required materials: " + ", ".join(bid.missing_materials) + ".")


def _require_matching_preview(payload, digest):
    if payload.get("quote_digest") and payload["quote_digest"] != digest:
        raise ValueError("The quote changed since preview. Preview it again before confirming or exporting.")


def preview_bid(payload: Dict[str, Any]) -> Dict[str, Any]:
    bid, workers, compliance_code, project_data, pricing_import = _build_bid_from_payload(payload)

    custom_adjustment_entries = [
        {
            "name": str(item.get("name") or ""),
            "mode": str(item.get("mode") or "$"),
            "value": round(float(item.get("value") or 0.0), 4),
            "applied_amount": round(float(item.get("applied_amount") or 0.0), 2),
        }
        for item in bid.custom_pricing_adjustment_entries
    ]
    custom_adjustments_total = round(float(bid.custom_pricing_adjustments_total), 2)
    final_before_floor_rounding = round(float(bid.final_before_floor_rounding), 2)
    minimum_bid_amount = round(max(0.0, float(bid.minimum_bid_amount or 0.0)), 2)
    rounding_mode = bid.normalized_rounding_mode
    rounding_increment = round(max(0.0, float(bid.rounding_increment or 0.0)), 2)
    minimum_floor_adjustment = round(float(bid.minimum_floor_adjustment), 2)
    rounding_adjustment = round(float(bid.rounding_adjustment), 2)
    final_bid_amount = round(float(bid.adjusted_final_bid_amount), 2)
    calculation_breakdown = _build_calculation_breakdown(
        bid=bid,
        custom_adjustment_entries=custom_adjustment_entries,
        custom_adjustments_total=custom_adjustments_total,
        final_amount_before_floor_rounding=final_before_floor_rounding,
        minimum_bid_amount=minimum_bid_amount,
        rounding_mode=rounding_mode,
        rounding_increment=rounding_increment,
        minimum_floor_adjustment=minimum_floor_adjustment,
        rounding_adjustment=rounding_adjustment,
        final_bid_amount=final_bid_amount,
    )

    return {
        "project_name": bid.project_name,
        "quote_digest": _quote_digest(_snapshot(bid, workers, compliance_code, project_data)),
        "missing_materials": bid.missing_materials,
        "subtotal": bid.subtotal,
        "total_with_markup": bid.total_with_markup,
        "final_bid_amount": final_bid_amount,
        "material_total": bid.subtotal_material,
        "labor_total": bid.subtotal_labor,
        "calculation_breakdown": calculation_breakdown,
        "sections": [
            {
                "name": s.name,
                "items": len(s.line_items),
                "material_total": s.total_material,
                "labor_total": s.total_labor,
                "section_total": s.section_total,
                "materials": [
                    {"sku": item.price_item.code, "name": item.price_item.name,
                     "unit": item.price_item.unit, "unit_price": item.price_item.unit_price,
                     "quantity": item.quantity}
                    for item in s.line_items if item.price_item.code != "LABOR"
                ],
            }
            for s in bid.sections
        ],
        "pricing_import": pricing_import,
    }


def export_bid_excel(payload: Dict[str, Any], output_path: Path) -> Path:
    bid, workers, compliance_code, project_data, _pricing_import = _build_bid_from_payload(payload)
    _require_complete_quote(bid)
    _require_matching_preview(payload, _quote_digest(_snapshot(bid, workers, compliance_code, project_data)))
    exporter = ExcelBidExporter()
    return exporter.export_bid(bid, output_path, workers=workers)


def export_bid_pdf(payload: Dict[str, Any], output_path: Path) -> Path:
    bid, workers, compliance_code, project_data, _pricing_import = _build_bid_from_payload(payload)
    _require_complete_quote(bid)
    _require_matching_preview(payload, _quote_digest(_snapshot(bid, workers, compliance_code, project_data)))
    exporter = PDFSubmittalExporter()
    return exporter.export_submittal(bid, output_path, compliance_code=compliance_code)


def confirm_bid_to_job(payload: Dict[str, Any], user_id: int) -> Dict[str, Any]:
    bid, workers, compliance_code, project_data, _pricing_import = _build_bid_from_payload(payload)
    _require_complete_quote(bid)
    digest = _quote_digest(_snapshot(bid, workers, compliance_code, project_data))
    _require_matching_preview(payload, digest)
    key = payload.get("confirmation_key") or f"legacy:{digest}"
    bid.saved_final_amount = round(bid.adjusted_final_bid_amount, 2)
    db = DBConnector()
    try:
        with db.transaction() as cursor:
            existing = cursor.execute("""
                SELECT q.quote_digest, b.project_id, b.bid_id, j.job_id, j.status
                FROM QuoteSnapshots q
                JOIN Bids b ON b.bid_id = q.bid_id
                LEFT JOIN Jobs j ON j.bid_id = b.bid_id AND j.user_id = q.user_id
                WHERE q.user_id = ? AND q.confirmation_key = ?
            """, (user_id, key)).fetchone()
            if existing:
                saved_digest, project_id, bid_id, job_id, status = existing
                if saved_digest != digest or job_id is None:
                    raise ValueError("This confirmation was already used. Preview a new quote to confirm again.")
            else:
                bid_repo = BidRepository(db)
                project_id = bid_repo.get_or_create_project(
                    user_id, bid.project_name, project_data, cursor=cursor,
                )
                bid_id = bid_repo.create_bid(user_id, project_id, bid, workers, compliance_code, cursor=cursor)
                job_id = JobRepository(db).create_job_from_bid(
                    bid_id, user_id, assigned_crew=[worker["name"].strip() for worker in workers
                                                   if worker.get("name", "").strip()], cursor=cursor,
                )
                cursor.execute("""
                    INSERT INTO QuoteSnapshots (bid_id, user_id, confirmation_key, quote_digest, snapshot_json)
                    VALUES (?, ?, ?, ?, ?)
                """, (bid_id, user_id, key, digest, json.dumps(_snapshot(bid, workers, compliance_code, project_data))))
                status = "awaiting_approval"
        return {
            "user_id": user_id, "project_id": project_id, "bid_id": bid_id,
            "job_id": job_id, "project_name": bid.project_name,
            "final_bid_amount": bid.saved_final_amount, "status": status,
        }
    finally:
        db.close()


def save_bid_autosave(user_id: int, payload: Dict[str, Any]) -> Dict[str, Any]:
    db = DBConnector()
    bid_repo = BidRepository(db)
    bid_repo.save_autosave(user_id=user_id, payload=payload)
    record = bid_repo.load_autosave_record(user_id)
    normalized_payload = _normalize_autosave_payload(record.get("payload") if record else None)
    return {
        "user_id": user_id,
        "has_autosave": bool(normalized_payload),
        "updated_at": record.get("updated_at") if record else None,
        "payload": normalized_payload,
    }


def load_bid_autosave(user_id: int) -> Dict[str, Any]:
    db = DBConnector()
    bid_repo = BidRepository(db)
    record = bid_repo.load_autosave_record(user_id)
    normalized_payload = _normalize_autosave_payload(record.get("payload") if record else None)
    return {
        "user_id": user_id,
        "has_autosave": bool(normalized_payload),
        "updated_at": record.get("updated_at") if record else None,
        "payload": normalized_payload,
    }


def clear_bid_autosave(user_id: int) -> Dict[str, Any]:
    db = DBConnector()
    bid_repo = BidRepository(db)
    bid_repo.clear_autosave(user_id)
    return {
        "user_id": user_id,
        "has_autosave": False,
        "updated_at": None,
        "payload": None,
    }

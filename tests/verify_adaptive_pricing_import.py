"""Regression checks for vendor-neutral pricing catalog imports."""

from pathlib import Path
import csv
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.adapters.excel_loader import load_pricing_catalog
from src.calculator.bid_calc import BidCalculator


def _write_csv(path: Path, rows: list[list[object]]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        csv.writer(handle).writerows(rows)


def main() -> None:
    with tempfile.TemporaryDirectory() as temp_dir:
        root = Path(temp_dir)

        vendor = root / "vendor_customer_prices.csv"
        _write_csv(vendor, [
            ["Acme Electrical Supply - effective July"],
            [],
            ["SKU", "Product Details", "Dealer Cost", "Customer Price", "UOM", "Case Pack", "UPC"],
            ["AT-100", "Copper air terminal 12 inch", "$8.00", "$15.00", "EA", "20", "001234567890"],
            ["GR-8", "Ground electrode 5/8 x 8", "21.50", "39.95", "EA", "5", "009876543210"],
        ])
        auto_items, auto_report = load_pricing_catalog(vendor, price_policy="auto")
        cost_items, _ = load_pricing_catalog(vendor, price_policy="cost")
        assert auto_report["items_imported"] == 2
        assert auto_items[0].unit_price == 15.0
        assert auto_items[0].sell_price == 15.0 and auto_items[0].cost_price == 8.0
        assert cost_items[0].unit_price == 8.0
        assert "upc" not in auto_report["sheet_details"][0]["mapped_columns"].get("sell_price", "").lower()
        calculator = BidCalculator(auto_items)
        assert calculator.find_item("ground rod").code == "GR-8"

        packaged = root / "packaged.tsv"
        packaged.write_text(
            "Item No\tItem Description\tSelling Price\tPricing Unit\tUnits Per Case\n"
            "CL-12\tUniversal bonding clamp\t120.00\tCASE\t12\n",
            encoding="utf-8",
        )
        packaged_items, _ = load_pricing_catalog(packaged)
        assert packaged_items[0].unit_price == 10.0
        assert packaged_items[0].package_quantity == 12.0

        extended = root / "job_cost_export.csv"
        _write_csv(extended, [
            ["Description", "Qty", "Extended Cost", "Weight", "UPC"],
            ["Bare copper conductor", "25", "$100.00", "18.2", "123456789012"],
        ])
        extended_items, extended_report = load_pricing_catalog(extended)
        assert extended_items[0].unit_price == 4.0
        assert extended_items[0].price_source == "total_price"
        assert extended_report["sheet_details"][0]["mapped_columns"]["total_price"] == "Extended Cost"

    erico = Path("data/inputs/ERICO Installer 6.1.25 Price List.xlsx")
    if erico.exists():
        items, report = load_pricing_catalog(erico)
        mapping = report["sheet_details"][0]["mapped_columns"]
        assert len(items) > 1900
        assert mapping["code"] == "PART NUMBER"
        assert mapping["name"] == "DESCRIPTION"
        assert mapping["list_price"] == "LIST PRICE"
        assert report["confidence"] >= 0.9

    print("Adaptive pricing import verification passed.")


if __name__ == "__main__":
    main()

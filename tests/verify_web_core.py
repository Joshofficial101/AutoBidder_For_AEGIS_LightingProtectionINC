"""Run as a standalone process; never use the live database."""
import gc
import os
from pathlib import Path
import sys
import tempfile
import sqlite3
import shutil
import subprocess
from datetime import date, datetime, timezone
from unittest.mock import patch


def verify(folder):
    root = Path(__file__).resolve().parents[1]
    sys.path[:0] = [str(root), str(root / "api_local")]
    os.environ["BIDMOTIVE_DATABASE_PATH"] = str(folder / "test.db")
    from app.main import app
    from app.services.auth_service import register_user
    from app.services.bidding_service import confirm_bid_to_job, preview_bid, export_bid_excel
    from app.services.jobs_service import approve_and_schedule_job, get_jobs_board, update_job_schedule
    from app.services.health_service import build_readiness_report
    from src.database.db_connector import DBConnector
    from src.database.bid_repository import BidRepository
    from src.exporters.pdf_export import PDFSubmittalExporter
    from openpyxl import load_workbook

    assert DBConnector.DB_PATH == folder / "test.db"
    assert not any("/plan-review" in p or "/parse/" in p for p in app.openapi()["paths"])
    users = [register_user(name, name + "@example.org", "Demo!Sample4892")["user_id"]
             for name in ("firstuser", "seconduser")]
    assert build_readiness_report(datetime.now(timezone.utc), app.version)["status"] == "ok"
    prices = folder / "vendor.csv"
    prices.write_text("SKU,Description,Customer Price,UOM\nAT1,Copper air terminal,15,EA\n"
                      "GR1,Ground rod,30,EA\nCW1,Copper conductor cable,4,FT\n"
                      "CS1,Cable support clamp,2,EA\nBW1,Copper bonding wire,3,FT\n", encoding="utf8")
    request = {"pricing_file_path": str(prices), "project_data": {
        "project_name": "Sample", "building_height_ft": 30, "roof_area_sqft": 2500,
        "perimeter_ft": 200, "num_corners": 4, "minimum_bid_amount": 10000,
        "rounding_mode": "up", "rounding_increment": 300,
        "custom_pricing_adjustments": [{"name": "Mobilization", "mode": "$", "value": 100}]}}
    preview = preview_bid(request)
    assert not preview["missing_materials"]
    request.update(quote_digest=preview["quote_digest"], confirmation_key="demo-confirm")
    try:
        with patch("app.services.bidding_service.JobRepository._log_activity", side_effect=RuntimeError("test failure")):
            confirm_bid_to_job(request, users[0])
        raise AssertionError("Injected error should abort confirmation")
    except RuntimeError as exc:
        assert str(exc) == "test failure"
    with sqlite3.connect(DBConnector.DB_PATH) as conn:
        for table in ("Projects", "Bids", "Jobs", "QuoteSnapshots"):
            assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone() == (0,)
    job = confirm_bid_to_job(request, users[0])
    assert job["final_bid_amount"] == preview["final_bid_amount"] == 10200
    assert confirm_bid_to_job(request, users[0]) == job
    db = DBConnector()
    try:
        with db.transaction() as cursor:
            cursor.execute("UPDATE Projects SET roof_area_sqft = 9000 WHERE project_id = ?", (job["project_id"],))
        loaded = BidRepository(db).load_bid(job["bid_id"])
    finally:
        db.close()
    assert loaded["project_data"]["roof_area_sqft"] == 2500
    assert loaded["bid"].adjusted_final_bid_amount == 10200
    assert loaded["bid"].custom_pricing_adjustments[0].name == "Mobilization"
    from src.exporters.excel_export import ExcelBidExporter
    ExcelBidExporter().export_bid(loaded["bid"], folder / "reopened.xlsx", workers=loaded["workers"])
    workbook = load_workbook(folder / "reopened.xlsx")
    assert any(cell == 10200 for ws in workbook for row in ws.values for cell in row)
    workbook.close()
    assert export_bid_excel(request, folder / "check.xlsx").exists()
    pdf = PDFSubmittalExporter().export_submittal(loaded["bid"], folder / "proposal.pdf")
    assert b"%PDF" == pdf.read_bytes()[:4]
    if os.getenv("BIDMOTIVE_TEST_PDF_PREVIEW") and (renderer := shutil.which("pdftoppm")):
        subprocess.run([renderer, "-r", "95", "-png", str(pdf),
                        os.environ["BIDMOTIVE_TEST_PDF_PREVIEW"]], check=True)
    assert get_jobs_board(users[0])["awaiting_approval"][0]["job_id"] == job["job_id"]
    assert not get_jobs_board(users[1])["awaiting_approval"]
    approve_and_schedule_job(job_id=job["job_id"], user_id=users[0], scheduled_date="2027-01-06",
                             assigned_crew=["Original crew"], note="Approved in regression test")
    try:
        update_job_schedule(users[1], job["job_id"], date(2027, 1, 8))
    except ValueError as exc:
        assert "not found" in str(exc)
    else:
        raise AssertionError("A second account must not edit this job")
    rescheduled = update_job_schedule(users[0], job["job_id"], date(2027, 1, 7))["job"]
    assert rescheduled["scheduled_date"] == "2027-01-07"
    assert rescheduled["status"] == "scheduled" and rescheduled["assigned_crew"] == ["Original crew"]
    assigned = update_job_schedule(users[0], job["job_id"], assigned_crew=["New crew"])["job"]
    assert assigned["assigned_crew"] == ["New crew"] and assigned["scheduled_date"] == "2027-01-07"
    def rejected(payload, error):
        try:
            confirm_bid_to_job(payload, users[0])
        except ValueError as exc:
            assert error in str(exc)
        else:
            raise AssertionError(f"Expected rejection: {error}")

    rejected({**request, "project_data": {}}, "building height")
    rejected({**request, "project_data": {**request["project_data"], "roof_area_sqft": 2600}}, "changed since preview")
    prices.write_text(prices.read_text(encoding="utf8") + "ALT1,Alternative strike point,25,EA\n", encoding="utf8")
    override_request = {**request, "project_data": {**request["project_data"], "material_skus": {"air_terminals": "ALT1"}}}
    assert preview_bid(override_request)["sections"][0]["materials"][0]["sku"] == "ALT1"
    prices.write_text("SKU,Description,Customer Price,UOM\nAT1,Copper air terminal,15,EA\n"
                      "CW1,Copper conductor,4,FT\n", encoding="utf8")
    assert "Cable supports" in preview_bid(request)["missing_materials"]
    rejected(request, "required materials")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        verify(Path(folder).resolve())
        gc.collect()
    print("Web core checks passed.")

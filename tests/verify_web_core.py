"""Run as a standalone process; never use the live database."""
import gc
import os
from pathlib import Path
import sys
import tempfile
from datetime import datetime, timezone


def verify(folder):
    root = Path(__file__).resolve().parents[1]
    sys.path[:0] = [str(root), str(root / "api_local")]
    os.environ["BIDMOTIVE_DATABASE_PATH"] = str(folder / "test.db")
    from app.main import app
    from app.services.auth_service import register_user
    from app.services.bidding_service import confirm_bid_to_job, preview_bid
    from app.services.jobs_service import get_jobs_board
    from app.services.health_service import build_readiness_report
    from src.database.db_connector import DBConnector

    assert DBConnector.DB_PATH == folder / "test.db"
    assert not any("/plan-review" in p or "/parse/" in p for p in app.openapi()["paths"])
    users = [register_user(name, name + "@example.org", "Demo!Sample4892")["user_id"]
             for name in ("firstuser", "seconduser")]
    assert build_readiness_report(datetime.now(timezone.utc), app.version)["status"] == "ok"
    prices = folder / "vendor.csv"
    prices.write_text("SKU,Description,Customer Price,UOM\nAT1,Copper air terminal,15,EA\n"
                      "GR1,Ground rod,30,EA\nCW1,Copper conductor cable,4,FT\n", encoding="utf8")
    request = {"pricing_file_path": str(prices), "project_data": {
        "project_name": "Sample", "building_height_ft": 30, "roof_area_sqft": 2500,
        "perimeter_ft": 200, "num_corners": 4}}
    preview = preview_bid(request)
    job = confirm_bid_to_job(request, users[0])
    assert job["final_bid_amount"] == preview["final_bid_amount"] > 0
    assert get_jobs_board(users[0])["awaiting_approval"][0]["job_id"] == job["job_id"]
    assert not get_jobs_board(users[1])["awaiting_approval"]


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as folder:
        verify(Path(folder).resolve())
        gc.collect()
    print("Web core checks passed.")

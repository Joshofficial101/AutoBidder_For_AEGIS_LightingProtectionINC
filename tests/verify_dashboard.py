"""Deterministic widget checks without modifying any database."""
from datetime import date, timedelta
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "api_local")]

from app.schemas import DashboardSummaryResponse
from app.services.dashboard_service import _summarize_jobs
from src.models.job import Job, JobFinancials

today = date(2026, 1, 10)


def job(id, status, **fields):
    return Job(job_id=id, bid_id=id, user_id=1, status=status, **fields)


jobs = [
    *[job(i, "scheduled", scheduled_date="2026-01-09") for i in range(1, 8)],
    *[job(i, "scheduled", scheduled_date=today.isoformat(), assigned_crew='["Crew"]') for i in range(8, 14)],
    *[job(i, "scheduled", scheduled_date=(today + timedelta(days=20 - i)).isoformat()) for i in range(14, 20)],
    job(20, "scheduled", scheduled_date=(today + timedelta(days=7)).isoformat()),
    job(21, "scheduled", scheduled_date=(today + timedelta(days=8)).isoformat()),
    job(22, "in_progress", start_date="2026-01-08"),
    job(23, "awaiting_approval", scheduled_date="2026-01-08"),
    job(24, "completed", completion_date="2026-01-05", bid_amount=1000),
    job(25, "invoiced", completion_date="2025-12-31", invoice_date="2026-01-09", bid_amount=600),
    job(26, "completed", completion_date="2026-01-09", bid_amount=500, updated_at="2026-01-09T12:00:00+00:00"),
    job(27, "completed", completion_date="2026-01-11", bid_amount=300, updated_at="2026-01-09 11:00:00"),
]


class Repo:
    def get_all_jobs(self, user_id):
        return jobs if user_id == 1 else []

    def get_job_financials_bulk(self, ids):
        if not ids:
            return {}
        assert set(ids) == {24, 26}
        return {
            24: JobFinancials(job_id=24, bid_amount=1000, estimated_materials=100,
                              estimated_labor_hours=2, estimated_labor_cost=100, net_profit=300),
            26: JobFinancials(job_id=26, bid_amount=500, estimated_materials=100,
                              estimated_labor_hours=2, estimated_labor_cost=100),
        }


def verify():
    report = DashboardSummaryResponse.model_validate(_summarize_jobs(Repo(), 1, today))
    metrics = report.metrics
    assert (metrics.overdue_count, metrics.today_count, metrics.upcoming_count) == (7, 6, 7)
    assert (len(report.overdue_jobs), len(report.todays_jobs), len(report.upcoming_jobs)) == (5, 5, 5)
    assert report.upcoming_jobs[0].job_id == 19
    assert metrics.crew_needed_count == 14
    assert len(report.attention_jobs) == 18
    assert [(item.job.job_id, item.reasons) for item in report.attention_jobs[:7]] == [
        (i, ["missed_start", "no_crew"]) for i in range(1, 8)
    ]
    assert {item.job.job_id for item in report.attention_jobs if "invoice" in item.reasons} == {24, 26, 27}
    assert report.as_of_date == today
    assert report.pipeline_counts == {
        "awaiting_approval": 1, "scheduled": 21, "in_progress": 1, "completed": 3, "invoiced": 1
    }
    assert metrics.active_jobs == 22 and metrics.awaiting_approval_jobs == 1
    assert metrics.completed_jobs == 2 and metrics.completed_not_invoiced_jobs == 3
    assert metrics.total_revenue == 1500 and metrics.total_profit == 300
    assert metrics.jobs_with_recorded_profit == 1 and metrics.profit_margin_pct == 30
    assert report.recent_jobs[0].job_id == 26
    empty = DashboardSummaryResponse.model_validate(_summarize_jobs(Repo(), 2, today))
    assert not empty.recent_jobs and empty.metrics.active_jobs == 0
    assert not empty.attention_jobs
    assert not empty.pipeline_counts
    assert empty.metrics.jobs_with_recorded_profit == 0 and empty.metrics.crew_needed_count == 0
    print("Dashboard widget checks passed.")


if __name__ == "__main__":
    verify()

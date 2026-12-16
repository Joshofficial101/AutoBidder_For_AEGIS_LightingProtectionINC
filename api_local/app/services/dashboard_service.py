from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, Optional

from src.database.db_connector import DBConnector
from src.database.job_repository import JobRepository
from src.models.job import Job

ACTIVE_STATUSES = {"scheduled", "in_progress", "inspection"}
COMPLETED_STATUSES = {"completed", "invoiced"}


def _parse_date(value: Optional[str]) -> Optional[date]:
    if not value:
        return None
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(value).date()
    except ValueError:
        return None


def _parse_datetime(value: Optional[str]) -> datetime:
    if not value:
        return datetime.min
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(value, fmt)
        except ValueError:
            continue
    try:
        parsed = datetime.fromisoformat(value)
        return parsed.astimezone(timezone.utc).replace(tzinfo=None) if parsed.tzinfo else parsed
    except ValueError:
        return datetime.min


def _job_to_item(job: Job) -> Dict[str, Any]:
    return {
        "job_id": int(job.job_id or 0),
        "project_name": job.project_name or f"Job #{job.job_id or 0}",
        "status": job.status,
        "status_display": job.status_display,
        "bid_amount": float(job.bid_amount or 0.0),
        "scheduled_date": job.scheduled_date,
        "start_date": job.start_date,
        "completion_date": job.completion_date,
        "invoice_number": job.invoice_number,
        "invoice_date": job.invoice_date,
        "assigned_crew": job.crew_list,
    }


def get_dashboard_summary(user_id: int) -> Dict[str, Any]:
    db = DBConnector()
    try:
        return _summarize_jobs(JobRepository(db), user_id, date.today())
    finally:
        db.close()


def _summarize_jobs(repo: JobRepository, user_id: int, today: date) -> Dict[str, Any]:
    all_jobs = repo.get_all_jobs(user_id)
    status_counts: Dict[str, int] = {}
    for job in all_jobs:
        status_counts[job.status] = status_counts.get(job.status, 0) + 1

    active_jobs = [j for j in all_jobs if j.status in ACTIVE_STATUSES]
    completed_jobs = [j for j in all_jobs if j.status in COMPLETED_STATUSES]
    current_year = today.year
    completed_jobs_current_year = [
        job for job in completed_jobs
        if date(current_year, 1, 1) <= (_parse_date(job.completion_date) or date.min) <= today
    ]
    completed_job_ids = [int(j.job_id) for j in completed_jobs_current_year if j.job_id]
    financials_by_job_id = repo.get_job_financials_bulk(completed_job_ids)

    total_revenue = sum(float(j.bid_amount or 0.0) for j in completed_jobs_current_year)
    total_profit = 0.0
    jobs_with_recorded_profit = 0
    recorded_profit_bid_value = 0.0

    for job in completed_jobs_current_year:
        if not job.job_id:
            continue
        financials = financials_by_job_id.get(int(job.job_id))
        if not financials:
            continue
        if financials.net_profit is not None:
            total_profit += float(financials.net_profit)
        elif financials.actual_materials_cost is not None and financials.actual_labor_cost is not None:
            total_profit += float(financials.bid_amount) - financials.calculated_total_costs
        else:
            continue
        jobs_with_recorded_profit += 1
        recorded_profit_bid_value += float(financials.bid_amount)

    profit_margin = (total_profit / recorded_profit_bid_value * 100.0) if recorded_profit_bid_value > 0 else 0.0

    upcoming_cutoff = today + timedelta(days=7)
    overdue_jobs = []
    todays_jobs = []
    upcoming_jobs = []

    for job in active_jobs:
        scheduled_date = _parse_date(job.scheduled_date)
        if scheduled_date == today:
            todays_jobs.append(job)

        # There is no separate due date. A past start date alone does not
        # mean a job that is already under way is overdue.
        if job.status == "scheduled" and scheduled_date and scheduled_date < today:
            overdue_jobs.append(job)
            continue

        if scheduled_date and today < scheduled_date <= upcoming_cutoff:
            upcoming_jobs.append(job)

    overdue_jobs.sort(
        key=lambda j: (_parse_date(j.scheduled_date) or date.min, j.job_id or 0)
    )
    todays_jobs.sort(key=lambda j: (j.scheduled_date or "", j.job_id or 0))
    upcoming_jobs.sort(key=lambda j: (_parse_date(j.scheduled_date) or date.max, j.job_id or 0))
    crew_needed = {j.job_id for j in overdue_jobs + todays_jobs + upcoming_jobs if not j.crew_list}
    overdue_ids = {job.job_id for job in overdue_jobs}
    attention = {}
    for job in overdue_jobs + todays_jobs + upcoming_jobs + all_jobs:
        if job.job_id in attention:
            continue
        reasons = []
        if job.job_id in overdue_ids:
            reasons.append("missed_start")
        if job.job_id in crew_needed:
            reasons.append("no_crew")
        if job.status == "awaiting_approval":
            reasons.append("approval")
        if job.status == "completed":
            reasons.append("invoice")
        if reasons:
            attention[job.job_id] = {"job": _job_to_item(job), "reasons": reasons}

    recent_jobs = sorted(
        all_jobs,
        key=lambda j: _parse_datetime(j.updated_at or j.created_at),
        reverse=True,
    )[:8]

    return {
        "user_id": user_id,
        "as_of_date": today.isoformat(),
        "pipeline_counts": status_counts,
        "attention_jobs": list(attention.values()),
        "metrics": {
            "current_year": current_year,
            "active_jobs": len(active_jobs),
            "completed_jobs": len(completed_jobs_current_year),
            "awaiting_approval_jobs": status_counts.get("awaiting_approval", 0),
            "completed_not_invoiced_jobs": status_counts.get("completed", 0),
            "total_revenue": round(total_revenue, 2),
            "total_profit": round(total_profit, 2),
            "profit_margin_pct": round(profit_margin, 2),
            "jobs_with_recorded_profit": jobs_with_recorded_profit,
            "overdue_count": len(overdue_jobs),
            "today_count": len(todays_jobs),
            "upcoming_count": len(upcoming_jobs),
            "crew_needed_count": len(crew_needed),
        },
        "overdue_jobs": [_job_to_item(j) for j in overdue_jobs[:5]],
        "todays_jobs": [_job_to_item(j) for j in todays_jobs[:5]],
        "upcoming_jobs": [_job_to_item(j) for j in upcoming_jobs[:5]],
        "recent_jobs": [_job_to_item(j) for j in recent_jobs],
    }

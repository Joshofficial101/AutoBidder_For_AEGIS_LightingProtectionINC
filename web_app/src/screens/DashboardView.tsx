import { useEffect, useState } from "react";
import { getBidAutosave, getDashboardSummary } from "../api/client";
import { BidAutosaveResponse, DashboardJobItem, DashboardSummaryResponse } from "../api/types";
import { money, formatDate } from "../shared/format";
import { NavKey } from "../shared/preferences";

function JobList({
  title,
  jobs,
  emptyText,
}: {
  title: string;
  jobs: DashboardJobItem[];
  emptyText: string;
}) {
  return (
    <article className="panel">
      <h2>{title}</h2>
      {jobs.length === 0 ? (
        <p>{emptyText}</p>
      ) : (
        <ul className="job-list">
          {jobs.map((job) => (
            <li key={job.job_id}>
              <div className="job-primary">
                <strong>{job.project_name}</strong>
                <span>{job.status_display}</span>
              </div>
              <div className="job-secondary">
                <span>{money.format(job.bid_amount || 0)}</span>
                <span>{formatDate(job.scheduled_date)}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function DashboardView({
  onNavigate,
  onCreateBidding,
  onResumeBidding,
  userId,
}: {
  onNavigate: (view: NavKey) => void;
  onCreateBidding: () => void;
  onResumeBidding: () => void;
  userId: number;
}) {
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [draftAutosave, setDraftAutosave] = useState<BidAutosaveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async (background = false) => {
    try {
      if (background) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const [summaryResult, autosaveResult] = await Promise.allSettled([getDashboardSummary(), getBidAutosave()]);
      if (summaryResult.status !== "fulfilled") {
        throw summaryResult.reason;
      }
      setSummary(summaryResult.value);
      if (autosaveResult.status === "fulfilled") {
        setDraftAutosave(autosaveResult.value);
      } else {
        setDraftAutosave(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      if (background) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadSummary();
  }, [userId]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      void loadSummary(true);
    }, 30000);
    return () => window.clearInterval(timer);
  }, [userId]);

  useEffect(() => {
    const refreshOnFocus = () => {
      if (document.visibilityState === "visible") {
        void loadSummary(true);
      }
    };

    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [userId]);

  if (loading && !summary) {
    return <section className="panel"><p>Loading dashboard...</p></section>;
  }

  if (error && !summary) {
    return (
      <section className="panel">
        <h2>Dashboard Error</h2>
        <p>{error}</p>
        <button className="nav-item" onClick={() => void loadSummary()} type="button">
          Retry
        </button>
      </section>
    );
  }
  if (!summary) {
    return (
      <section className="panel">
        <h2>Dashboard Error</h2>
        <p>No dashboard data available.</p>
      </section>
    );
  }

  const crewAttentionIds = new Set<number>();
  for (const job of [...summary.overdue_jobs, ...summary.todays_jobs, ...summary.upcoming_jobs]) {
    if ((job.assigned_crew?.length ?? 0) === 0) {
      crewAttentionIds.add(job.job_id);
    }
  }
  const crewAttentionCount = crewAttentionIds.size;
  const topOverdueJob = summary.overdue_jobs[0];
  const topTodayJob = summary.todays_jobs[0];
  const topUpcomingJob = summary.upcoming_jobs[0];
  const draftProjectName = String(draftAutosave?.payload?.summary?.project_name || "").trim();

  return (
    <>
      <section className="page-intro">
        <div>
          <p className="eyebrow">Workspace overview</p>
          <h1>Good to see you.</h1>
          <p>Keep bids moving, spot what needs attention, and stay ahead of the week.</p>
        </div>
      </section>
      {error ? (
        <section className="panel error-panel">
          <p>{error}</p>
        </section>
      ) : null}
      <section className="kpi-grid">
        <article className="panel">
          <h2>Total Revenue</h2>
          <p className="kpi-value">{money.format(summary.metrics.total_revenue)}</p>
          <p className="kpi-meta">{summary.metrics.current_year} completed work</p>
        </article>
        <article className="panel">
          <h2>Net Profit</h2>
          <p className="kpi-value">{money.format(summary.metrics.total_profit)}</p>
          <p className="kpi-meta">{summary.metrics.current_year} completed work</p>
        </article>
        <article className="panel">
          <h2>Active Jobs</h2>
          <p className="kpi-value">{summary.metrics.active_jobs}</p>
          <p className="kpi-meta">In progress or scheduled</p>
        </article>
        <article className="panel">
          <h2>Completed Jobs</h2>
          <p className="kpi-value">{summary.metrics.completed_jobs}</p>
          <p className="kpi-meta">Completed in {summary.metrics.current_year}</p>
        </article>
        <article className="panel">
          <h2>Awaiting Approval</h2>
          <p className="kpi-value">{summary.metrics.awaiting_approval_jobs}</p>
          <p className="kpi-meta">Ready to schedule</p>
        </article>
        <article className="panel">
          <h2>Completed Not Invoiced</h2>
          <p className="kpi-value">{summary.metrics.completed_not_invoiced_jobs}</p>
          <p className="kpi-meta">Needs invoice follow-up</p>
        </article>
      </section>

      <section className="panel-grid">
        <JobList
          title="Overdue Jobs"
          jobs={summary.overdue_jobs}
          emptyText="No overdue jobs."
        />
        <JobList
          title="Today's Jobs"
          jobs={summary.todays_jobs}
          emptyText="No jobs scheduled for today."
        />
        <JobList
          title="Upcoming (7 Days)"
          jobs={summary.upcoming_jobs}
          emptyText="No upcoming jobs in the next 7 days."
        />
        <article className="panel">
          <h2>Quick Actions</h2>
          <div className="action-stack">
            {draftAutosave?.has_autosave ? (
              <button className="nav-item" onClick={onResumeBidding} type="button">
                {draftProjectName ? `Continue ${draftProjectName}` : "Continue Last Project"}
              </button>
            ) : null}
            <button className="nav-item" onClick={onCreateBidding} type="button">
              Create New Bid
            </button>
            <button className="nav-item" onClick={() => onNavigate("jobs")} type="button">
              Open Jobs Board
            </button>
            <button className="nav-item" onClick={() => void loadSummary()} type="button" disabled={refreshing}>
              {refreshing ? "Refreshing..." : "Refresh Dashboard"}
            </button>
            <p className="file-picker-hint">Auto-refreshes every 30 seconds and on window focus.</p>
          </div>
        </article>
      </section>

      <section className="panel">
        <div className="settings-section-header">
          <h2>Action Center</h2>
          <button className="nav-item compact" onClick={() => void loadSummary()} type="button" disabled={refreshing}>
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
        <div className="action-center-grid">
          <article className="action-center-item">
            <h3>Awaiting Approval</h3>
            <p className="action-center-count">{summary.metrics.awaiting_approval_jobs}</p>
            <p className="action-center-note">Jobs waiting for approval before they can be scheduled.</p>
            <button className="nav-item compact" onClick={() => onNavigate("jobs")} type="button">
              Review in Jobs
            </button>
          </article>
          <article className="action-center-item">
            <h3>Overdue Jobs</h3>
            <p className="action-center-count">{summary.overdue_jobs.length}</p>
            <p className="action-center-note">
              {topOverdueJob
                ? `Most urgent: ${topOverdueJob.project_name}`
                : "No overdue jobs right now."}
            </p>
            <button className="nav-item compact" onClick={() => onNavigate("jobs")} type="button">
              Resolve in Jobs
            </button>
          </article>
          <article className="action-center-item">
            <h3>Completed Not Invoiced</h3>
            <p className="action-center-count">{summary.metrics.completed_not_invoiced_jobs}</p>
            <p className="action-center-note">Completed jobs still waiting for invoice entry.</p>
            <button className="nav-item compact" onClick={() => onNavigate("jobs")} type="button">
              Invoice in Jobs
            </button>
          </article>
          <article className="action-center-item">
            <h3>Crew Assignment Needed</h3>
            <p className="action-center-count">{crewAttentionCount}</p>
            <p className="action-center-note">
              {crewAttentionCount > 0
                ? "Visible due/overdue jobs without assigned crew."
                : "All visible due jobs have assigned crew."}
            </p>
            <button className="nav-item compact" onClick={() => onNavigate("jobs")} type="button">
              Assign Crew
            </button>
          </article>
          <article className="action-center-item">
            <h3>Today&apos;s Schedule</h3>
            <p className="action-center-count">{summary.todays_jobs.length}</p>
            <p className="action-center-note">
              {topTodayJob
                ? `Next today: ${topTodayJob.project_name}`
                : "No jobs scheduled for today."}
            </p>
            <button className="nav-item compact" onClick={() => onNavigate("calendar")} type="button">
              Open Calendar
            </button>
          </article>
          <article className="action-center-item">
            <h3>Upcoming (7 Days)</h3>
            <p className="action-center-count">{summary.upcoming_jobs.length}</p>
            <p className="action-center-note">
              {topUpcomingJob
                ? `Next up: ${topUpcomingJob.project_name}`
                : "No upcoming jobs in the next 7 days."}
            </p>
            <button className="nav-item compact" onClick={() => onNavigate("calendar")} type="button">
              Plan Schedule
            </button>
          </article>
        </div>
      </section>
    </>
  );
}

import { useEffect, useRef, useState } from "react";
import { getBidAutosave, getDashboardSummary } from "../api/client";
import type { BidAutosaveResponse, DashboardSummaryResponse } from "../api/types";
import { addDays, fromIsoDate, normalizeJobDate, toIsoDate } from "../shared/format";
import type { JobsSelection } from "./JobsView";
import { jobsBoardColumns } from "../shared/preferences";

const jobDate = (value?: string | null) => {
  const date = normalizeJobDate(value);
  return date ? fromIsoDate(date).toLocaleDateString() : "Not scheduled";
};

const reasonLabels = {
  missed_start: "Missed scheduled start",
  no_crew: "No crew assigned",
  approval: "Awaiting approval",
  invoice: "Ready for invoice entry",
};

export function DashboardView({
  onOpenJobs,
  onOpenCalendar,
  onCreateBidding,
  onResumeBidding,
  userId,
}: {
  onOpenJobs: (selection: JobsSelection) => void;
  onOpenCalendar: (date: string, mode: "day" | "week") => void;
  onCreateBidding: () => void;
  onResumeBidding: () => void;
  userId: number;
}) {
  const [summary, setSummary] = useState<DashboardSummaryResponse | null>(null);
  const [draftAutosave, setDraftAutosave] = useState<BidAutosaveResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draftError, setDraftError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [schedule, setSchedule] = useState<"today" | "upcoming">("today");
  const [showAllAttention, setShowAllAttention] = useState(false);
  const requestInFlight = useRef(false);

  const loadSummary = async (background = false) => {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    try {
      if (background) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      const [summaryResult, autosaveResult] = await Promise.allSettled([getDashboardSummary(), getBidAutosave()]);
      if (summaryResult.status !== "fulfilled") {
        throw summaryResult.reason;
      }
      if (!Array.isArray(summaryResult.value?.attention_jobs) || !summaryResult.value?.as_of_date) {
        throw new Error("BidMotive’s API is still running an older version. Stop the original launcher with Ctrl+C, run run_web.cmd again, then retry.");
      }
      setSummary(summaryResult.value);
      setLastUpdated(new Date());
      setError(null);
      if (autosaveResult.status === "fulfilled") {
        setDraftAutosave(autosaveResult.value);
      }
      setDraftError(autosaveResult.status === "rejected");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      requestInFlight.current = false;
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

  const { metrics, attention_jobs: attentionJobs } = summary;
  const scheduleJobs = schedule === "today" ? summary.todays_jobs : summary.upcoming_jobs;
  const scheduleCount = schedule === "today" ? metrics.today_count : metrics.upcoming_count;
  const draftName = String(draftAutosave?.payload?.summary?.project_name || "").trim();
  const savedAt = draftAutosave?.updated_at;
  // Older autosaves store UTC timestamps without an offset.
  const draftSaved = savedAt ? new Date(/Z$|[+-]\d{2}:\d{2}$/.test(savedAt) ? savedAt : `${savedAt}Z`) : null;
  const cards = [
    { label: "Active Jobs", count: metrics.active_jobs, filter: "active" },
    { label: "Completed Jobs", count: metrics.completed_jobs, filter: "completed_ytd", hint: `Completed in ${metrics.current_year}` },
    { label: "Awaiting Approval", count: metrics.awaiting_approval_jobs, filter: "awaiting_approval" },
    { label: "Completed Not Invoiced", count: metrics.completed_not_invoiced_jobs, filter: "completed" },
  ] as const;

  return (
    <>
      <section className="page-intro">
        <div>
          <p className="eyebrow">Workspace overview</p>
          <h1>Dashboard</h1>
          <p>See what needs attention and plan the work ahead.</p>
        </div>
        <div className="dashboard-bid-actions">
          <div className="dashboard-bid-buttons">
            <button className="primary-cta" type="button" onClick={onCreateBidding}>Create New Bid</button>
            {draftAutosave?.has_autosave && (
              <button className="primary-cta" type="button" onClick={onResumeBidding}>Continue Draft</button>
            )}
          </div>
          {draftAutosave?.has_autosave && (
            <small className="dashboard-draft-meta">{draftName || "Untitled draft"}{draftSaved && !Number.isNaN(draftSaved.valueOf()) ? ` · Saved ${draftSaved.toLocaleString()}` : ""}</small>
          )}
        </div>
      </section>

      <div className="dashboard-controls dashboard-refresh">
        <small>Last updated: {lastUpdated?.toLocaleTimeString() ?? "—"}</small>
        <button className="nav-item compact" type="button" onClick={() => void loadSummary(true)} disabled={refreshing}>
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>
      {error && <p className="panel error-panel" role="status">Showing last available data. Refresh failed: {error}</p>}
      {draftError && <p role="status">Couldn’t check your saved draft. Refresh to try again.</p>}

      <section className="kpi-grid" aria-label="Job counts">
        {cards.map((card) => (
          <button className="panel dashboard-kpi" type="button" key={card.filter}
            onClick={() => onOpenJobs({ filter: card.filter, asOf: summary.as_of_date })}>
            <span className="dashboard-kpi-label">{card.label}</span>
            <span className="kpi-value">{card.count}</span>
            <span className="kpi-meta">{"hint" in card ? card.hint : "View matching jobs"} →</span>
          </button>
        ))}
      </section>

      <section className="panel dashboard-pipeline" aria-labelledby="dashboard-pipeline-title">
        <div className="dashboard-panel-heading">
          <h2 id="dashboard-pipeline-title">Job Pipeline</h2>
          <small>Current stage · All dates</small>
        </div>
        {!summary.pipeline_counts && <p role="status">Restart BidMotive to load stage counts. You can still open each stage.</p>}
        <ol className="dashboard-pipeline-stages">
          {jobsBoardColumns.map((stage) => (
            <li key={stage.key}>
              <button className={`dashboard-pipeline-stage status-${stage.key}`} type="button"
                onClick={() => onOpenJobs({ filter: stage.key })}>
                <span>{stage.label}</span>
                <span className="dashboard-pipeline-count">{summary.pipeline_counts ? summary.pipeline_counts[stage.key] ?? 0 : "—"}</span>
                <small>View jobs <span aria-hidden="true">→</span></small>
              </button>
            </li>
          ))}
        </ol>
      </section>

      <section className="dashboard-work-grid">
        <article className="panel dashboard-schedule">
          <div className="dashboard-panel-heading">
            <h2>Schedule</h2>
            <button className="nav-item compact" type="button" onClick={() => onOpenCalendar(
              schedule === "today" ? summary.as_of_date : normalizeJobDate(scheduleJobs[0]?.scheduled_date) ?? toIsoDate(addDays(fromIsoDate(summary.as_of_date), 1)),
              schedule === "today" ? "day" : "week",
            )}>Open Calendar</button>
          </div>
          <div className="dashboard-controls" role="group" aria-label="Schedule period">
            <button className="nav-item compact" type="button" aria-pressed={schedule === "today"}
              onClick={() => setSchedule("today")}>Today ({metrics.today_count})</button>
            <button className="nav-item compact" type="button" aria-pressed={schedule === "upcoming"}
              onClick={() => setSchedule("upcoming")}>Next 7 Days ({metrics.upcoming_count})</button>
          </div>
          {scheduleJobs.length === 0 ? <p>No jobs scheduled {schedule === "today" ? "today" : "in the next 7 days"}.</p> : (
            <ul className="job-list dashboard-job-list">
              {scheduleJobs.map((job) => (
                <li key={job.job_id}>
                  <div>
                    <button className="dashboard-job-link" type="button" onClick={() => onOpenJobs({ jobId: job.job_id })}>{job.project_name}</button>
                    <p>{jobDate(job.scheduled_date)} · {job.status_display}</p>
                    <p>Crew: {job.assigned_crew?.join(", ") || "Not assigned"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {scheduleCount > scheduleJobs.length && <p>Showing {scheduleJobs.length} of {scheduleCount}. See Calendar for more.</p>}
        </article>

        <article className="panel dashboard-attention">
          <div className="dashboard-panel-heading">
            <h2>Needs Attention <span className="jobs-count">{attentionJobs.length}</span></h2>
            <button className="nav-item compact" type="button" onClick={() => onOpenJobs({})}>Open Jobs Board</button>
          </div>
          {attentionJobs.length === 0 ? <p>You’re caught up. No jobs need attention.</p> : (
            <ul className="job-list dashboard-job-list">
              {(showAllAttention ? attentionJobs : attentionJobs.slice(0, 6)).map(({ job, reasons }) => (
                <li key={job.job_id}>
                  <div>
                    <button className="dashboard-job-link" type="button" onClick={() => onOpenJobs({ jobId: job.job_id })}>{job.project_name}</button>
                    <p>{reasons.map((reason) => reasonLabels[reason]).join(" · ")}</p>
                    {job.scheduled_date && <small>{jobDate(job.scheduled_date)}</small>}
                  </div>
                  <div className="dashboard-controls">
                    {reasons.includes("missed_start") && <button className="nav-item compact" type="button" onClick={() => onOpenJobs({ jobId: job.job_id, action: "reschedule" })}>Reschedule</button>}
                    {reasons.includes("no_crew") && <button className="nav-item compact" type="button" onClick={() => onOpenJobs({ jobId: job.job_id, action: "crew" })}>Assign Crew</button>}
                    {reasons.includes("approval") && <button className="nav-item compact" type="button" onClick={() => onOpenJobs({ jobId: job.job_id })}>Review for Approval</button>}
                    {reasons.includes("invoice") && <button className="nav-item compact" type="button" onClick={() => onOpenJobs({ jobId: job.job_id })}>Enter Invoice</button>}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {attentionJobs.length > 6 && (
            <button className="nav-item compact" type="button" aria-expanded={showAllAttention} onClick={() => setShowAllAttention(!showAllAttention)}>
              {showAllAttention ? "Show Fewer" : `Show All ${attentionJobs.length} Jobs`}
            </button>
          )}
        </article>
        <article className="panel dashboard-recent">
          <div className="dashboard-panel-heading">
            <h2>Recently Updated Jobs</h2>
            <small>Pick up where you left off</small>
          </div>
          {summary.recent_jobs.length ? (
            <ul className="job-list dashboard-job-list dashboard-recent-grid">
              {summary.recent_jobs.map((job) => (
                <li key={job.job_id}>
                  <div>
                    <button className="dashboard-job-link" type="button" onClick={() => onOpenJobs({ jobId: job.job_id })}>{job.project_name}</button>
                    <p>{job.status_display} · {jobDate(job.scheduled_date)}</p>
                    <p>Crew: {job.assigned_crew?.join(", ") || "Not assigned"}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p>Confirmed bids will appear here as jobs, so you can get back to them without searching the Jobs Board.</p>
          )}
        </article>
      </section>
    </>
  );
}

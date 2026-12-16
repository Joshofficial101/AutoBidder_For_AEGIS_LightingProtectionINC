import { useEffect, useState } from "react";
import { approveJob, getJobsBoard, updateJobSchedule, updateJobStatus } from "../api/client";
import { DashboardJobItem, JobBoardStatus, JobsBoardResponse } from "../api/types";
import { money, formatDate, normalizeJobDate } from "../shared/format";
import { WorkflowAlertSettings, jobsBoardColumns, readWorkflowAlertSettings, workflowAlertLevelClass, workflowAlertLabel, evaluateWorkflowAlert } from "../shared/preferences";

export type JobsSelection = {
  filter?: "active" | "completed_ytd" | JobBoardStatus;
  asOf?: string;
  jobId?: number;
  action?: "reschedule" | "crew";
};

export function JobsView({
  userId,
  onOpenJobFiles,
  selection,
  onClearSelection,
}: {
  userId: number;
  onOpenJobFiles: (jobId: number) => void;
  selection: JobsSelection;
  onClearSelection: () => void;
}) {
  const [board, setBoard] = useState<JobsBoardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingJobId, setUpdatingJobId] = useState<number | null>(null);
  const [workflowInputs, setWorkflowInputs] = useState<
    Record<
      number,
      {
        scheduled_date: string;
        start_date: string;
        completion_date: string;
        invoice_date: string;
        invoice_number: string;
        assigned_crew: string;
        note: string;
      }
    >
  >({});
  const [alertSettings, setAlertSettings] = useState<WorkflowAlertSettings>(() => readWorkflowAlertSettings(userId));

  const formatCrewInput = (crew: string[]): string =>
    crew
      .map((member) => member.trim())
      .filter((member) => member.length > 0)
      .join(", ");

  const getWorkflowInput = (job: DashboardJobItem) =>
    workflowInputs[job.job_id] ?? {
      scheduled_date: normalizeJobDate(job.scheduled_date) ?? "",
      start_date: "",
      completion_date: "",
      invoice_date: "",
      invoice_number: "",
      assigned_crew: formatCrewInput(job.assigned_crew ?? []),
      note: "",
    };

  const setWorkflowInput = (
    job: DashboardJobItem,
    key:
      | "scheduled_date"
      | "start_date"
      | "completion_date"
      | "invoice_date"
      | "invoice_number"
      | "assigned_crew"
      | "note",
    value: string,
  ) => {
    setWorkflowInputs((prev) => ({
      ...prev,
      [job.job_id]: {
        ...getWorkflowInput(job),
        [key]: value,
      },
    }));
  };

  const clearWorkflowInput = (jobId: number) => {
    setWorkflowInputs((prev) => {
      const next = { ...prev };
      delete next[jobId];
      return next;
    });
  };

  useEffect(() => {
    const next = readWorkflowAlertSettings(userId);
    setAlertSettings(next);
  }, [userId]);

  const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value.trim());
  const parseCrewCsv = (value: string): string[] =>
    value
      .split(",")
      .map((member) => member.trim())
      .filter((member) => member.length > 0);

  const loadBoard = async (refreshOnly: boolean) => {
    try {
      if (refreshOnly) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const payload = await getJobsBoard();
      setBoard(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load jobs board");
    } finally {
      if (refreshOnly) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadBoard(false);
  }, [userId]);

  const handleStatusAdvance = async (job: DashboardJobItem, nextStatus: JobBoardStatus) => {
    const input = getWorkflowInput(job);
    const note = input.note.trim();
    const crews = parseCrewCsv(input.assigned_crew);
    const payload: {
      new_status: JobBoardStatus;
      note?: string;
      start_date?: string;
      completion_date?: string;
      invoice_date?: string;
      invoice_number?: string;
      assigned_crew?: string[];
    } = {
      new_status: nextStatus,
    };

    if (nextStatus === "in_progress") {
      if (!isIsoDate(input.start_date)) {
        setError("Enter a valid start date in YYYY-MM-DD format.");
        return;
      }
      if (crews.length === 0) {
        setError("Enter assigned crew (comma-separated) before moving to In Progress.");
        return;
      }
      if (!note) {
        setError("Add a transition note before moving to In Progress.");
        return;
      }
      payload.start_date = input.start_date.trim();
      payload.assigned_crew = crews;
      payload.note = note;
    } else if (nextStatus === "inspection") {
      if (!note) {
        setError("Add a transition note before moving to Inspection.");
        return;
      }
      payload.note = note;
    } else if (nextStatus === "completed") {
      if (!isIsoDate(input.completion_date)) {
        setError("Enter a valid completion date in YYYY-MM-DD format.");
        return;
      }
      if (!note) {
        setError("Add a transition note before marking Completed.");
        return;
      }
      payload.completion_date = input.completion_date.trim();
      payload.note = note;
    } else if (nextStatus === "invoiced") {
      if (!isIsoDate(input.invoice_date)) {
        setError("Enter a valid invoice date in YYYY-MM-DD format.");
        return;
      }
      if (!input.invoice_number.trim()) {
        setError("Invoice number is required before marking Invoiced.");
        return;
      }
      if (!note) {
        setError("Add a transition note before marking Invoiced.");
        return;
      }
      payload.invoice_date = input.invoice_date.trim();
      payload.invoice_number = input.invoice_number.trim();
      payload.note = note;
    }

    try {
      setUpdatingJobId(job.job_id);
      setError(null);
      await updateJobStatus(job.job_id, payload);
      clearWorkflowInput(job.job_id);
      await loadBoard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update job status");
    } finally {
      setUpdatingJobId(null);
    }
  };

  const handleApproveAndSchedule = async (job: DashboardJobItem) => {
    const input = getWorkflowInput(job);
    const scheduledDate = input.scheduled_date.trim();
    const crews = parseCrewCsv(input.assigned_crew);
    const note = input.note.trim();

    if (!isIsoDate(scheduledDate)) {
      setError("Enter a valid scheduled date in YYYY-MM-DD format before approving.");
      return;
    }
    if (crews.length === 0) {
      setError("Enter assigned crew (comma-separated) before approving.");
      return;
    }
    if (!note) {
      setError("Add an approval note before scheduling.");
      return;
    }

    try {
      setUpdatingJobId(job.job_id);
      setError(null);
      await approveJob(job.job_id, {
        scheduled_date: scheduledDate,
        assigned_crew: crews,
        note,
      });
      clearWorkflowInput(job.job_id);
      await loadBoard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to approve and schedule job");
    } finally {
      setUpdatingJobId(null);
    }
  };

  const saveSchedule = async (job: DashboardJobItem, action: "reschedule" | "crew") => {
    const input = getWorkflowInput(job);
    const crews = parseCrewCsv(input.assigned_crew);
    if (action === "reschedule" ? !input.scheduled_date : crews.length === 0) {
      setError(action === "reschedule" ? "Choose a scheduled date." : "Enter at least one crew member.");
      return;
    }
    setUpdatingJobId(job.job_id);
    setError(null);
    try {
      await updateJobSchedule(job.job_id, action === "reschedule"
        ? { scheduled_date: input.scheduled_date }
        : { assigned_crew: crews });
      clearWorkflowInput(job.job_id);
      await loadBoard(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update the schedule.");
    } finally {
      setUpdatingJobId(null);
    }
  };

  if (loading) {
    return <section className="panel"><p>Loading jobs board...</p></section>;
  }

  if (!board) {
    return (
      <section className="panel">
        <h2>Jobs Board Error</h2>
        <p>{error ?? "No jobs board data available."}</p>
        <button className="nav-item" onClick={() => void loadBoard(false)} type="button">
          Retry
        </button>
      </section>
    );
  }

  const focused = !!(selection.filter || selection.jobId);
  const columns = jobsBoardColumns.map((column) => ({
    ...column,
    jobs: board[column.key].filter((job) => {
      if (selection.jobId) return job.job_id === selection.jobId;
      if (selection.filter === "active") return ["scheduled", "in_progress", "inspection"].includes(column.key);
      if (selection.filter === "completed_ytd") {
        const completed = normalizeJobDate(job.completion_date);
        return !!(selection.asOf && completed && ["completed", "invoiced"].includes(column.key)
          && completed.slice(0, 4) === selection.asOf.slice(0, 4) && completed <= selection.asOf);
      }
      return !selection.filter || selection.filter === column.key;
    }),
  })).filter((column) => !focused || column.jobs.length > 0);
  const filterLabel = selection.jobId ? `Job #${selection.jobId}` : {
    active: "Active jobs",
    completed_ytd: "Completed this year",
    awaiting_approval: "Awaiting approval",
    scheduled: "Scheduled",
    in_progress: "In progress",
    inspection: "Inspection",
    completed: "Completed, not invoiced",
    invoiced: "Invoiced",
  }[selection.filter ?? "active"];

  return (
    <section className="panel-stack jobs-board-shell">
      <article className="panel jobs-board-header">
        <div>
          <h2>Jobs Board</h2>
          <p>
            Track and advance jobs through approval, execution, completion, and invoicing with required
            transition fields.
          </p>
        </div>
        <div className="jobs-header-actions">
          {focused && <button className="nav-item" type="button" onClick={onClearSelection}>Show All Jobs</button>}
          <button
            className="nav-item"
            onClick={() => void loadBoard(true)}
            type="button"
            disabled={refreshing || updatingJobId !== null}
          >
            {refreshing ? "Refreshing..." : "Refresh Board"}
          </button>
        </div>
      </article>

      {error ? <article className="panel error-panel"><p>{error}</p></article> : null}

      {focused && <p className="jobs-focus-note">Showing: {filterLabel}</p>}
      {focused && columns.length === 0 && <p className="panel">No matching jobs.</p>}
      <section className={focused ? "jobs-board-grid jobs-board-filtered" : "jobs-board-grid"}>
        {columns.map((column) => {
          const jobs = column.jobs;
          const nextStatus = column.nextStatus;
          return (
            <article key={column.key} className={`panel jobs-column status-${column.key}`}>
              <header className="jobs-column-header">
                <h3>{column.label}</h3>
                <span className="jobs-count">{jobs.length}</span>
              </header>

              <div className="jobs-column-list">
                {jobs.length === 0 ? (
                  <p className="jobs-empty">{column.emptyText}</p>
                ) : (
                  jobs.map((job) => {
                    const input = getWorkflowInput(job);
                    const workflowAlert = evaluateWorkflowAlert(job, alertSettings);
                    return (
                      <article
                        key={job.job_id}
                        className={`job-board-card${workflowAlertLevelClass(workflowAlert)}`}
                      >
                        <div className="job-primary">
                          <strong>{job.project_name}</strong>
                          <div className="job-status-row">
                            <span className="job-status-chip">{job.status_display}</span>
                            {workflowAlert !== "none" ? (
                              <span className={`job-alert-chip ${workflowAlert}`}>
                                {workflowAlertLabel(workflowAlert)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div className="job-secondary">
                          <span>{money.format(job.bid_amount || 0)}</span>
                          <span>{formatDate(job.scheduled_date)}</span>
                        </div>

                        {job.assigned_crew && job.assigned_crew.length > 0 ? (
                          <p className="calendar-job-crew">Crew: {job.assigned_crew.join(", ")}</p>
                        ) : null}
                        {job.invoice_number ? (
                          <p className="calendar-job-crew">
                            Invoice: {job.invoice_number} ({formatDate(job.invoice_date)})
                          </p>
                        ) : null}
                        {selection.jobId === job.job_id && selection.action === "reschedule" && column.key === "scheduled" && (
                          <form className="jobs-approve-row" onSubmit={(event) => { event.preventDefault(); void saveSchedule(job, "reschedule"); }}>
                            <label>New scheduled date <input required type="date" className="jobs-date-input"
                              value={input.scheduled_date} onChange={(e) => setWorkflowInput(job, "scheduled_date", e.target.value)} /></label>
                            <button className="nav-item compact" disabled={updatingJobId !== null}>Save Scheduled Date</button>
                          </form>
                        )}
                        {selection.jobId === job.job_id && selection.action === "crew" && ["scheduled", "in_progress", "inspection"].includes(column.key) && (
                          <form className="jobs-approve-row" onSubmit={(event) => { event.preventDefault(); void saveSchedule(job, "crew"); }}>
                            <label>Crew (comma-separated) <input required className="jobs-date-input"
                              value={input.assigned_crew} onChange={(e) => setWorkflowInput(job, "assigned_crew", e.target.value)} /></label>
                            <button className="nav-item compact" disabled={updatingJobId !== null}>Save Crew</button>
                          </form>
                        )}
                        <div className="jobs-card-actions">
                          <button
                            className="nav-item compact"
                            type="button"
                            onClick={() => onOpenJobFiles(job.job_id)}
                          >
                            View PDF / Excel
                          </button>
                        </div>

                        {column.actionType === "approve" && column.actionLabel ? (
                          <div className="jobs-approve-row">
                            <input
                              className="jobs-date-input"
                              placeholder="Scheduled date (YYYY-MM-DD)"
                              value={input.scheduled_date}
                              onChange={(e) => setWorkflowInput(job, "scheduled_date", e.target.value)}
                              disabled={updatingJobId === job.job_id}
                            />
                            <input
                              className="jobs-date-input"
                              placeholder="Assigned crew (comma-separated)"
                              value={input.assigned_crew}
                              onChange={(e) => setWorkflowInput(job, "assigned_crew", e.target.value)}
                              disabled={updatingJobId === job.job_id}
                            />
                            <textarea
                              className="jobs-note-input"
                              placeholder="Approval note"
                              value={input.note}
                              onChange={(e) => setWorkflowInput(job, "note", e.target.value)}
                              disabled={updatingJobId === job.job_id}
                            />
                            <button
                              className="nav-item compact jobs-advance-btn"
                              onClick={() => void handleApproveAndSchedule(job)}
                              type="button"
                              disabled={updatingJobId === job.job_id}
                            >
                              {updatingJobId === job.job_id ? "Updating..." : column.actionLabel}
                            </button>
                          </div>
                        ) : null}

                        {column.actionType === "advance" && nextStatus && column.actionLabel ? (
                          <div className="jobs-approve-row">
                            {nextStatus === "in_progress" ? (
                              <>
                                <input
                                  className="jobs-date-input"
                                  placeholder="Start date (YYYY-MM-DD)"
                                  value={input.start_date}
                                  onChange={(e) => setWorkflowInput(job, "start_date", e.target.value)}
                                  disabled={updatingJobId === job.job_id}
                                />
                                <input
                                  className="jobs-date-input"
                                  placeholder="Assigned crew (comma-separated)"
                                  value={input.assigned_crew}
                                  onChange={(e) => setWorkflowInput(job, "assigned_crew", e.target.value)}
                                  disabled={updatingJobId === job.job_id}
                                />
                              </>
                            ) : null}

                            {nextStatus === "completed" ? (
                              <input
                                className="jobs-date-input"
                                placeholder="Completion date (YYYY-MM-DD)"
                                value={input.completion_date}
                                onChange={(e) => setWorkflowInput(job, "completion_date", e.target.value)}
                                disabled={updatingJobId === job.job_id}
                              />
                            ) : null}

                            {nextStatus === "invoiced" ? (
                              <>
                                <input
                                  className="jobs-date-input"
                                  placeholder="Invoice date (YYYY-MM-DD)"
                                  value={input.invoice_date}
                                  onChange={(e) => setWorkflowInput(job, "invoice_date", e.target.value)}
                                  disabled={updatingJobId === job.job_id}
                                />
                                <input
                                  className="jobs-date-input"
                                  placeholder="Invoice number"
                                  value={input.invoice_number}
                                  onChange={(e) => setWorkflowInput(job, "invoice_number", e.target.value)}
                                  disabled={updatingJobId === job.job_id}
                                />
                              </>
                            ) : null}

                            <textarea
                              className="jobs-note-input"
                              placeholder="Transition note"
                              value={input.note}
                              onChange={(e) => setWorkflowInput(job, "note", e.target.value)}
                              disabled={updatingJobId === job.job_id}
                            />
                            <button
                              className="nav-item compact jobs-advance-btn"
                              onClick={() => void handleStatusAdvance(job, nextStatus)}
                              type="button"
                              disabled={updatingJobId === job.job_id}
                            >
                              {updatingJobId === job.job_id ? "Updating..." : column.actionLabel}
                            </button>
                          </div>
                        ) : null}

                        {!column.actionType ? (
                          <p className="jobs-complete-label">Workflow complete</p>
                        ) : null}
                      </article>
                    );
                  })
                )}
              </div>
            </article>
          );
        })}
      </section>
    </section>
  );
}

import { useEffect, useState } from "react";
import { downloadJobExcel, downloadJobPdf, getCalendarJobs } from "../api/client";
import { CalendarJobItem, CalendarJobsResponse } from "../api/types";
import { money, formatDate, toIsoDate, fromIsoDate, addDays, startOfWeek, endOfWeek, startOfMonth, endOfMonth, normalizeJobDate } from "../shared/format";
import { sanitizeFileName, downloadBlob } from "../shared/files";
import { NavKey, CalendarViewMode, WorkflowAlertSettings, readWorkflowAlertSettings, workflowAlertLevelClass, workflowAlertLabel, evaluateWorkflowAlert } from "../shared/preferences";

const calendarWeekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function jobDateKeys(job: CalendarJobItem): string[] {
  const keys = [
    normalizeJobDate(job.scheduled_date),
    normalizeJobDate(job.start_date),
    normalizeJobDate(job.completion_date),
  ].filter((value): value is string => Boolean(value));

  return Array.from(new Set(keys));
}

function calendarRange(currentDate: Date, viewMode: CalendarViewMode): { start: string; end: string } {
  if (viewMode === "week") {
    return { start: toIsoDate(startOfWeek(currentDate)), end: toIsoDate(endOfWeek(currentDate)) };
  }
  if (viewMode === "day") {
    const day = toIsoDate(currentDate);
    return { start: day, end: day };
  }
  return { start: toIsoDate(startOfMonth(currentDate)), end: toIsoDate(endOfMonth(currentDate)) };
}
export function CalendarView({
  userId,
  onNavigate,
  onOpenJobFiles,
  initialSchedule,
}: {
  userId: number;
  onNavigate: (view: NavKey) => void;
  onOpenJobFiles: (jobId: number) => void;
  initialSchedule?: { date: string; mode: "day" | "week" };
}) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>(initialSchedule?.mode ?? "month");
  const [currentDate, setCurrentDate] = useState<Date>(() => initialSchedule ? fromIsoDate(initialSchedule.date) : new Date());
  const [selectedDate, setSelectedDate] = useState<string>(toIsoDate(new Date()));
  const [statusFilter, setStatusFilter] = useState("");
  const [crewFilter, setCrewFilter] = useState("");
  const [calendarData, setCalendarData] = useState<CalendarJobsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jobActionBusy, setJobActionBusy] = useState<string | null>(null);
  const [jobActionNotice, setJobActionNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);
  const [alertSettings, setAlertSettings] = useState<WorkflowAlertSettings>(() => readWorkflowAlertSettings(userId));

  const currentDateKey = toIsoDate(currentDate);
  const range = calendarRange(currentDate, viewMode);

  const loadCalendar = async (refreshOnly: boolean) => {
    try {
      if (refreshOnly) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      const payload = await getCalendarJobs({
        start_date: range.start,
        end_date: range.end,
        status: statusFilter || undefined,
        crew: crewFilter || undefined,
      });
      setCalendarData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load calendar jobs");
    } finally {
      if (refreshOnly) {
        setRefreshing(false);
      } else {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    void loadCalendar(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [range.start, range.end, statusFilter, crewFilter, userId]);

  useEffect(() => {
    setAlertSettings(readWorkflowAlertSettings(userId));
  }, [userId]);

  useEffect(() => {
    setSelectedDate(currentDateKey);
  }, [currentDateKey]);

  const movePeriod = (delta: number) => {
    setCurrentDate((prev) => {
      const next = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate());
      if (viewMode === "month") {
        next.setMonth(next.getMonth() + delta);
      } else if (viewMode === "week") {
        next.setDate(next.getDate() + delta * 7);
      } else {
        next.setDate(next.getDate() + delta);
      }
      return next;
    });
  };

  const jobsByDate = new Map<string, CalendarJobItem[]>();
  for (const job of calendarData?.jobs ?? []) {
    for (const dateKey of jobDateKeys(job)) {
      if (dateKey < range.start || dateKey > range.end) {
        continue;
      }
      const existing = jobsByDate.get(dateKey) ?? [];
      if (!existing.some((candidate) => candidate.job_id === job.job_id)) {
        existing.push(job);
      }
      jobsByDate.set(dateKey, existing);
    }
  }

  const selectedJobs = jobsByDate.get(selectedDate) ?? [];

  const exportNameForJob = (job: CalendarJobItem, extension: "pdf" | "xlsx"): string => {
    const safeName = sanitizeFileName(job.project_name || `job_${job.job_id}`).replace(/_+/g, "_");
    return `${safeName || `job_${job.job_id}`}_${job.job_id}.${extension}`;
  };

  const handleCalendarJobDownload = async (job: CalendarJobItem, kind: "pdf" | "excel") => {
    const busyKey = `${kind}-${job.job_id}`;
    try {
      setJobActionBusy(busyKey);
      setJobActionNotice(null);
      const blob = kind === "pdf" ? await downloadJobPdf(job.job_id) : await downloadJobExcel(job.job_id);
      downloadBlob(exportNameForJob(job, kind === "pdf" ? "pdf" : "xlsx"), blob);
      setJobActionNotice({
        type: "success",
        message: `${kind === "pdf" ? "PDF" : "Excel"} downloaded for job #${job.job_id}.`,
      });
    } catch (err) {
      setJobActionNotice({
        type: "error",
        message: err instanceof Error ? err.message : `Failed to download ${kind.toUpperCase()} for job #${job.job_id}.`,
      });
    } finally {
      setJobActionBusy(null);
    }
  };

  const renderJobCard = (job: CalendarJobItem) => {
    const workflowAlert = evaluateWorkflowAlert(job, alertSettings);
    const pdfBusy = jobActionBusy === `pdf-${job.job_id}`;
    const excelBusy = jobActionBusy === `excel-${job.job_id}`;
    const anyBusy = pdfBusy || excelBusy;
    return (
      <article
        key={`${job.job_id}-${job.status}`}
        className={`calendar-job-card status-${job.status}${workflowAlertLevelClass(workflowAlert)}`}
      >
        <div className="job-primary">
          <strong>{job.project_name}</strong>
          <div className="job-status-row">
            <span className="job-status-chip">{job.status_display}</span>
            {workflowAlert !== "none" ? (
              <span className={`job-alert-chip ${workflowAlert}`}>{workflowAlertLabel(workflowAlert)}</span>
            ) : null}
          </div>
        </div>
        <div className="job-secondary">
          <span>{money.format(job.bid_amount || 0)}</span>
          <span>{formatDate(job.scheduled_date)}</span>
        </div>
        {job.assigned_crew.length > 0 ? (
          <p className="calendar-job-crew">Crew: {job.assigned_crew.join(", ")}</p>
        ) : null}
        <div className="calendar-job-actions">
          <button className="nav-item compact" type="button" onClick={() => onOpenJobFiles(job.job_id)} disabled={anyBusy}>
            Open Job Files
          </button>
          <button className="nav-item compact" type="button" onClick={() => onNavigate("jobs")} disabled={anyBusy}>
            Open Jobs Board
          </button>
          <button
            className="nav-item compact"
            type="button"
            onClick={() => void handleCalendarJobDownload(job, "pdf")}
            disabled={anyBusy}
          >
            {pdfBusy ? "Downloading PDF..." : "Download PDF"}
          </button>
          <button
            className="nav-item compact"
            type="button"
            onClick={() => void handleCalendarJobDownload(job, "excel")}
            disabled={anyBusy}
          >
            {excelBusy ? "Downloading Excel..." : "Download Excel"}
          </button>
        </div>
      </article>
    );
  };

  const renderMonthView = () => {
    const monthStart = startOfMonth(currentDate);
    const daysInMonth = endOfMonth(currentDate).getDate();
    const startOffset = (monthStart.getDay() + 6) % 7;

    const cells: Array<Date | null> = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(new Date(currentDate.getFullYear(), currentDate.getMonth(), day));
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    return (
      <div className="calendar-month-grid">
        {calendarWeekdays.map((label) => (
          <div key={label} className="calendar-weekday">{label}</div>
        ))}
        {cells.map((cellDate, index) => {
          if (!cellDate) {
            return <div key={`empty-${index}`} className="calendar-day-cell calendar-day-empty" />;
          }

          const dateKey = toIsoDate(cellDate);
          const dayJobs = jobsByDate.get(dateKey) ?? [];
          const isToday = dateKey === toIsoDate(new Date());
          const isSelected = dateKey === selectedDate;

          return (
            <button
              key={dateKey}
              className={`calendar-day-cell${isToday ? " today" : ""}${isSelected ? " selected" : ""}`}
              type="button"
              onClick={() => setSelectedDate(dateKey)}
            >
              <span className="calendar-day-number">{cellDate.getDate()}</span>
              <div className="calendar-day-jobs">
                {dayJobs.slice(0, 2).map((job) => (
                  <span
                    key={`${dateKey}-${job.job_id}`}
                    className={`calendar-job-pill status-${job.status}${workflowAlertLevelClass(
                      evaluateWorkflowAlert(job, alertSettings),
                    )}`}
                  >
                    {job.project_name}
                  </span>
                ))}
                {dayJobs.length > 2 ? <span className="calendar-more-pill">+{dayJobs.length - 2} more</span> : null}
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  const renderWeekView = () => {
    const weekStart = startOfWeek(currentDate);
    const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));

    return (
      <div className="calendar-week-grid">
        {days.map((day) => {
          const dateKey = toIsoDate(day);
          const dayJobs = jobsByDate.get(dateKey) ?? [];
          const isToday = dateKey === toIsoDate(new Date());
          return (
            <section key={dateKey} className={`calendar-week-column${isToday ? " today" : ""}`}>
              <button
                className="calendar-week-header"
                type="button"
                onClick={() => setSelectedDate(dateKey)}
              >
                <strong>{calendarWeekdays[(day.getDay() + 6) % 7]}</strong>
                <span>{day.toLocaleDateString()}</span>
              </button>
              <div className="calendar-week-jobs">
                {dayJobs.length > 0 ? dayJobs.map((job) => renderJobCard(job)) : <p className="calendar-empty-day">No jobs</p>}
              </div>
            </section>
          );
        })}
      </div>
    );
  };

  const renderDayView = () => {
    const dayJobs = jobsByDate.get(currentDateKey) ?? [];
    return (
      <section className="calendar-day-view">
        {dayJobs.length > 0 ? dayJobs.map((job) => renderJobCard(job)) : <p>No jobs scheduled for this day.</p>}
      </section>
    );
  };

  const title =
    viewMode === "month"
      ? currentDate.toLocaleDateString(undefined, { month: "long", year: "numeric" })
      : viewMode === "week"
        ? `${startOfWeek(currentDate).toLocaleDateString()} - ${endOfWeek(currentDate).toLocaleDateString()}`
        : currentDate.toLocaleDateString(undefined, {
            weekday: "long",
            month: "long",
            day: "numeric",
            year: "numeric",
          });

  if (loading) {
    return <section className="panel"><p>Loading calendar...</p></section>;
  }

  if (!calendarData) {
    return (
      <section className="panel">
        <h2>Calendar Error</h2>
        <p>{error ?? "No calendar data available."}</p>
        <button className="nav-item" onClick={() => void loadCalendar(false)} type="button">
          Retry
        </button>
      </section>
    );
  }

  return (
    <section className="panel-stack calendar-shell">
      <article className="panel calendar-header-panel">
        <div className="calendar-nav-row">
          <div className="calendar-nav-controls">
            <button className="nav-item compact" type="button" onClick={() => movePeriod(-1)}>
              Prev
            </button>
            <button className="nav-item compact" type="button" onClick={() => setCurrentDate(new Date())}>
              Today
            </button>
            <button className="nav-item compact" type="button" onClick={() => movePeriod(1)}>
              Next
            </button>
            <h2>{title}</h2>
          </div>

          <div className="calendar-view-toggle">
            {(["month", "week", "day"] as CalendarViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                className={`nav-item compact${viewMode === mode ? " active" : ""}`}
                onClick={() => setViewMode(mode)}
              >
                {mode[0].toUpperCase() + mode.slice(1)}
              </button>
            ))}
          </div>
        </div>

        <div className="calendar-filter-row">
          <label>
            Status
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All</option>
              <option value="awaiting_approval">Awaiting Approval</option>
              <option value="scheduled">Scheduled</option>
              <option value="in_progress">In Progress</option>
              <option value="inspection">Inspection</option>
              <option value="completed">Completed</option>
              <option value="invoiced">Invoiced</option>
            </select>
          </label>
          <label>
            Crew
            <select value={crewFilter} onChange={(e) => setCrewFilter(e.target.value)}>
              <option value="">All Crew</option>
              {calendarData.available_crews.map((crew) => (
                <option key={crew} value={crew}>{crew}</option>
              ))}
            </select>
          </label>
          <button
            className="nav-item compact"
            type="button"
            onClick={() => void loadCalendar(true)}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </article>

      {error ? <article className="panel error-panel"><p>{error}</p></article> : null}
      {jobActionNotice ? (
        <article className={`panel export-notice ${jobActionNotice.type}`}>
          <p>{jobActionNotice.message}</p>
        </article>
      ) : null}

      <article className="panel calendar-main-panel">
        {viewMode === "month" ? renderMonthView() : null}
        {viewMode === "week" ? renderWeekView() : null}
        {viewMode === "day" ? renderDayView() : null}
      </article>

      <article className="panel">
        <h2>Jobs on {fromIsoDate(selectedDate).toLocaleDateString()}</h2>
        {selectedJobs.length > 0 ? (
          <div className="calendar-selected-list">{selectedJobs.map((job) => renderJobCard(job))}</div>
        ) : (
          <p>No jobs mapped to this date.</p>
        )}
      </article>
    </section>
  );
}

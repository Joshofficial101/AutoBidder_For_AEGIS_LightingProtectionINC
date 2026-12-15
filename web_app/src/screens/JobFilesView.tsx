import { useEffect, useState } from "react";
import { cleanupJobExports, downloadJobExcel, downloadJobHistoricalExport, downloadJobPdf, getJobAssetDetail, getJobAssetsIndex } from "../api/client";
import { JobAssetDetailResponse, JobAssetListItem, JobAssetsIndexResponse } from "../api/types";
import { money, formatDate } from "../shared/format";
import { sanitizeFileName, downloadBlob } from "../shared/files";

export function JobFilesView({ userId, initialJobId }: { userId: number; initialJobId: number | null }) {
  const [indexData, setIndexData] = useState<JobAssetsIndexResponse | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<number | null>(initialJobId);
  const [detail, setDetail] = useState<JobAssetDetailResponse | null>(null);
  const [loadingIndex, setLoadingIndex] = useState(true);
  const [refreshingIndex, setRefreshingIndex] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [downloadingKind, setDownloadingKind] = useState<"excel" | "pdf" | null>(null);
  const [downloadingHistoryId, setDownloadingHistoryId] = useState<number | null>(null);
  const [historyTypeFilter, setHistoryTypeFilter] = useState<"all" | "excel" | "pdf">("all");
  const [historyDateFrom, setHistoryDateFrom] = useState("");
  const [historyDateTo, setHistoryDateTo] = useState("");
  const [cleanupDaysInput, setCleanupDaysInput] = useState("90");
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailMessage, setDetailMessage] = useState<string | null>(null);

  const loadIndex = async (refreshOnly: boolean) => {
    try {
      if (refreshOnly) {
        setRefreshingIndex(true);
      } else {
        setLoadingIndex(true);
      }
      setError(null);
      const payload = await getJobAssetsIndex();
      setIndexData(payload);
      setSelectedJobId((prev) => {
        const hasJob = (jobId: number | null) =>
          jobId !== null && payload.jobs.some((job) => job.job_id === jobId);
        if (hasJob(initialJobId)) {
          return initialJobId;
        }
        if (hasJob(prev)) {
          return prev;
        }
        return payload.jobs[0]?.job_id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load job files.");
      setIndexData(null);
      setSelectedJobId(null);
    } finally {
      if (refreshOnly) {
        setRefreshingIndex(false);
      } else {
        setLoadingIndex(false);
      }
    }
  };

  useEffect(() => {
    void loadIndex(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!initialJobId || !indexData) {
      return;
    }
    if (indexData.jobs.some((job) => job.job_id === initialJobId)) {
      setSelectedJobId(initialJobId);
    }
  }, [initialJobId, indexData]);

  useEffect(() => {
    if (!selectedJobId) {
      setDetail(null);
      setDetailError(null);
      setDetailMessage(null);
      return;
    }
    setDetailMessage(null);
    void loadSelectedJobDetail(selectedJobId);
  }, [selectedJobId]);

  const loadSelectedJobDetail = async (jobId: number) => {
    try {
      setLoadingDetail(true);
      setDetailError(null);
      const payload = await getJobAssetDetail(jobId);
      setDetail(payload);
    } catch (err) {
      setDetail(null);
      setDetailError(err instanceof Error ? err.message : "Failed to load job details.");
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleDownload = async (kind: "excel" | "pdf") => {
    if (!selectedJobId) {
      return;
    }
    try {
      setDetailError(null);
      setDetailMessage(null);
      setDownloadingKind(kind);
      const blob = kind === "excel" ? await downloadJobExcel(selectedJobId) : await downloadJobPdf(selectedJobId);
      const base = sanitizeFileName(
        `${detail?.job.project_name || `job_${selectedJobId}`}_${selectedJobId}`,
      ).replace(/_+/g, "_");
      const extension = kind === "excel" ? "xlsx" : "pdf";
      const suffix = kind === "excel" ? "bid" : "submittal";
      downloadBlob(`${base}_${suffix}.${extension}`, blob);
      await loadSelectedJobDetail(selectedJobId);
      setDetailMessage(`Saved new ${kind.toUpperCase()} export version.`);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadingKind(null);
    }
  };

  const handleDownloadHistory = async (exportId: number, fileName: string) => {
    if (!selectedJobId) {
      return;
    }
    try {
      setDetailError(null);
      setDetailMessage(null);
      setDownloadingHistoryId(exportId);
      const blob = await downloadJobHistoricalExport(selectedJobId, exportId);
      const safeName = sanitizeFileName(fileName).replace(/_+/g, "_") || `job_${selectedJobId}_export`;
      downloadBlob(safeName, blob);
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Historical export download failed.");
    } finally {
      setDownloadingHistoryId(null);
    }
  };

  const handleCleanupOldExports = async () => {
    if (!selectedJobId) {
      return;
    }
    const days = Number.parseInt(cleanupDaysInput, 10);
    if (!Number.isFinite(days) || days < 1) {
      setDetailError("Enter a valid number of days (1 or more).");
      return;
    }
    if (!window.confirm(`Delete saved exports older than ${days} days for this job?`)) {
      return;
    }
    try {
      setCleanupBusy(true);
      setDetailError(null);
      setDetailMessage(null);
      const result = await cleanupJobExports(selectedJobId, days);
      await loadSelectedJobDetail(selectedJobId);
      const skippedNote = result.skipped_files > 0 ? ` (${result.skipped_files} file(s) skipped).` : ".";
      setDetailMessage(
        `Cleanup complete: removed ${result.deleted_records} record(s), deleted ${result.deleted_files} file(s)${skippedNote}`,
      );
    } catch (err) {
      setDetailError(err instanceof Error ? err.message : "Cleanup failed.");
    } finally {
      setCleanupBusy(false);
    }
  };

  const fromDateMs =
    historyDateFrom.trim().length > 0
      ? Date.parse(`${historyDateFrom.trim()}T00:00:00`)
      : Number.NaN;
  const toDateMs =
    historyDateTo.trim().length > 0
      ? Date.parse(`${historyDateTo.trim()}T23:59:59.999`)
      : Number.NaN;

  const filteredExportHistory = (detail?.export_history ?? []).filter((item) => {
    if (historyTypeFilter !== "all" && item.export_type !== historyTypeFilter) {
      return false;
    }
    const createdAtMs = Date.parse(item.created_at);
    if (!Number.isNaN(fromDateMs)) {
      if (Number.isNaN(createdAtMs) || createdAtMs < fromDateMs) {
        return false;
      }
    }
    if (!Number.isNaN(toDateMs)) {
      if (Number.isNaN(createdAtMs) || createdAtMs > toDateMs) {
        return false;
      }
    }
    return true;
  });

  if (loadingIndex) {
    return <section className="panel"><p>Loading job files...</p></section>;
  }

  return (
    <section className="panel-stack">
      <article className="panel jobs-board-header">
        <div>
          <h2>Job Files</h2>
          <p>Review each job&apos;s PDF, Excel, cost breakdown, and supporting details.</p>
        </div>
        <div className="jobs-header-actions">
          <button className="nav-item" type="button" onClick={() => void loadIndex(true)} disabled={refreshingIndex}>
            {refreshingIndex ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </article>

      {error ? <article className="panel error-panel"><p>{error}</p></article> : null}

      <section className="job-files-layout">
        <article className="panel job-files-list-panel">
          <h3>Jobs</h3>
          {indexData && indexData.jobs.length > 0 ? (
            <div className="job-files-list">
              {indexData.jobs.map((job: JobAssetListItem) => (
                <button
                  key={job.job_id}
                  className={`job-files-list-item${selectedJobId === job.job_id ? " active" : ""}`}
                  type="button"
                  onClick={() => setSelectedJobId(job.job_id)}
                >
                  <strong>{job.project_name}</strong>
                  <span>{job.status_display}</span>
                  <span>{money.format(job.bid_amount || 0)}</span>
                  <span>{formatDate(job.scheduled_date)}</span>
                </button>
              ))}
            </div>
          ) : (
            <p>No jobs found.</p>
          )}
        </article>

        <article className="panel job-files-detail-panel">
          {loadingDetail ? <p>Loading selected job details...</p> : null}
          {detailError ? <p className="alerts-modal-error">{detailError}</p> : null}
          {detailMessage ? <p className="bidding-profile-feedback">{detailMessage}</p> : null}
          {!loadingDetail && !detail && !detailError ? (
            <p>Select a job to view file access and pricing details.</p>
          ) : null}
          {detail ? (
            <div className="job-files-detail-content">
              <div className="settings-section-header">
                <h3>{detail.job.project_name}</h3>
                <div className="bidding-profile-actions">
                  <button
                    className="nav-item compact"
                    type="button"
                    onClick={() => void handleDownload("excel")}
                    disabled={downloadingKind !== null || !detail.can_export_excel}
                  >
                    {downloadingKind === "excel" ? "Preparing..." : "Export New Excel"}
                  </button>
                  <button
                    className="nav-item compact"
                    type="button"
                    onClick={() => void handleDownload("pdf")}
                    disabled={downloadingKind !== null || !detail.can_export_pdf}
                  >
                    {downloadingKind === "pdf" ? "Preparing..." : "Export New PDF"}
                  </button>
                </div>
              </div>

              <div className="preview-grid">
                <div>Status: {detail.job.status_display}</div>
                <div>Bid Amount: {money.format(detail.job.bid_amount || 0)}</div>
                <div>Scheduled: {formatDate(detail.job.scheduled_date)}</div>
                <div>Start: {formatDate(detail.job.start_date)}</div>
                <div>Completion: {formatDate(detail.job.completion_date)}</div>
                <div>Invoice: {detail.job.invoice_number || "Not invoiced"}</div>
              </div>

              {detail.job.assigned_crew.length > 0 ? (
                <p className="calendar-job-crew">Crew: {detail.job.assigned_crew.join(", ")}</p>
              ) : (
                <p className="calendar-job-crew">Crew: Not assigned</p>
              )}

              <div className="job-files-breakdown-grid">
                <article className="job-files-card">
                  <h4>Cost Summary</h4>
                  <ul className="calc-line-list">
                    <li><span>Material</span><strong>{money.format(detail.cost_summary.material_total)}</strong></li>
                    <li><span>Labor</span><strong>{money.format(detail.cost_summary.labor_total)}</strong></li>
                    <li><span>Subtotal</span><strong>{money.format(detail.cost_summary.subtotal)}</strong></li>
                    <li><span>With Markup</span><strong>{money.format(detail.cost_summary.total_with_markup)}</strong></li>
                    <li><span>Final Bid</span><strong>{money.format(detail.cost_summary.final_bid_amount)}</strong></li>
                  </ul>
                </article>

                <article className="job-files-card">
                  <h4>Pricing Inputs</h4>
                  <ul className="calc-line-list">
                    <li><span>Labor Markup</span><strong>{detail.cost_summary.labor_markup_pct.toFixed(2)}%</strong></li>
                    <li><span>Overhead</span><strong>{detail.cost_summary.overhead_pct.toFixed(2)}%</strong></li>
                    <li><span>Profit</span><strong>{detail.cost_summary.profit_pct.toFixed(2)}%</strong></li>
                    <li><span>Shipping</span><strong>{money.format(detail.cost_summary.shipping_amount)}</strong></li>
                    <li><span>Use Tax</span><strong>{detail.cost_summary.use_tax_pct.toFixed(2)}%</strong></li>
                  </ul>
                </article>

                <article className="job-files-card">
                  <h4>Financial Snapshot</h4>
                  {detail.financial_summary ? (
                    <ul className="calc-line-list">
                      <li><span>Payment Status</span><strong>{detail.financial_summary.payment_status}</strong></li>
                      <li><span>Amount Paid</span><strong>{money.format(detail.financial_summary.amount_paid || 0)}</strong></li>
                      <li><span>Total Costs</span><strong>{money.format(detail.financial_summary.total_costs || 0)}</strong></li>
                      <li><span>Net Profit</span><strong>{money.format(detail.financial_summary.net_profit || 0)}</strong></li>
                      <li><span>Margin</span><strong>{(detail.financial_summary.profit_margin_pct || 0).toFixed(2)}%</strong></li>
                    </ul>
                  ) : (
                    <p>No financial tracking entered yet.</p>
                  )}
                </article>
              </div>

              <div className="job-files-breakdown-grid">
                <article className="job-files-card">
                  <h4>Workers</h4>
                  {detail.workers.length > 0 ? (
                    <ul className="job-list">
                      {detail.workers.map((worker, index) => (
                        <li key={`${worker.name}-${index}`}>
                          <div className="job-primary">
                            <strong>{worker.name}</strong>
                            <span>{worker.hours}h</span>
                          </div>
                          <div className="job-secondary">
                            <span>{money.format(worker.wage_per_hour)}/hr</span>
                            <span>{money.format(worker.total_cost)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No worker rows found for this job.</p>
                  )}
                </article>

                <article className="job-files-card">
                  <h4>Sections</h4>
                  {detail.sections.length > 0 ? (
                    <ul className="job-list">
                      {detail.sections.map((section) => (
                        <li key={section.name}>
                          <div className="job-primary">
                            <strong>{section.name}</strong>
                            <span>{section.items} items</span>
                          </div>
                          <div className="job-secondary">
                            <span>{money.format(section.material_total)}</span>
                            <span>{money.format(section.section_total)}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No bid sections found for this job.</p>
                  )}
                </article>

                <article className="job-files-card">
                  <h4>Documents</h4>
                  {detail.documents.length > 0 ? (
                    <ul className="job-list">
                      {detail.documents.map((doc) => (
                        <li key={doc.document_id}>
                          <div className="job-primary">
                            <strong>{doc.document_type}</strong>
                            <span>{doc.tag || "untagged"}</span>
                          </div>
                          <div className="job-secondary">
                            <span>{formatDate(doc.uploaded_at)}</span>
                            <span title={doc.file_path}>{doc.file_path}</span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No job documents uploaded yet.</p>
                  )}
                </article>

                <article className="job-files-card">
                  <h4>Export History</h4>
                  <div className="job-files-history-controls">
                    <label>
                      Type
                      <select value={historyTypeFilter} onChange={(e) => setHistoryTypeFilter(e.target.value as "all" | "excel" | "pdf")}>
                        <option value="all">All</option>
                        <option value="excel">Excel</option>
                        <option value="pdf">PDF</option>
                      </select>
                    </label>
                    <label>
                      From
                      <input
                        type="date"
                        value={historyDateFrom}
                        onChange={(e) => setHistoryDateFrom(e.target.value)}
                      />
                    </label>
                    <label>
                      To
                      <input
                        type="date"
                        value={historyDateTo}
                        onChange={(e) => setHistoryDateTo(e.target.value)}
                      />
                    </label>
                  </div>
                  <div className="job-files-history-cleanup">
                    <label>
                      Delete Older Than (days)
                      <input
                        value={cleanupDaysInput}
                        onChange={(e) => setCleanupDaysInput(e.target.value)}
                        placeholder="90"
                      />
                    </label>
                    <button
                      className="nav-item compact"
                      type="button"
                      onClick={() => void handleCleanupOldExports()}
                      disabled={cleanupBusy}
                    >
                      {cleanupBusy ? "Deleting..." : "Delete Old Exports"}
                    </button>
                  </div>
                  {filteredExportHistory.length > 0 ? (
                    <ul className="job-list">
                      {filteredExportHistory.map((item) => (
                        <li key={item.export_id}>
                          <div className="job-primary">
                            <strong>{item.file_name}</strong>
                            <span>{item.export_type.toUpperCase()}</span>
                          </div>
                          <div className="job-secondary">
                            <span>{formatDate(item.created_at)}</span>
                            <span>{item.file_exists ? "Available" : "Missing"}</span>
                          </div>
                          <div className="jobs-card-actions">
                            <button
                              className="nav-item compact"
                              type="button"
                              onClick={() => void handleDownloadHistory(item.export_id, item.file_name)}
                              disabled={!item.file_exists || downloadingHistoryId === item.export_id}
                            >
                              {downloadingHistoryId === item.export_id ? "Opening..." : "Open Saved Version"}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No export versions match your filters. Export a PDF/Excel or adjust filters.</p>
                  )}
                </article>
              </div>
            </div>
          ) : null}
        </article>
      </section>
    </section>
  );
}

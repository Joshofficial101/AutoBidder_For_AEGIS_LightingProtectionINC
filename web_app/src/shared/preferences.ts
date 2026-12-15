import { DashboardJobItem, JobBoardStatus, JobsBoardResponse } from "../api/types";
import { toNumber, fromIsoDate, normalizeJobDate, daysBetween } from "./format";

export const LEGACY_SERVER_PATHS_ENABLED = import.meta.env.VITE_ENABLE_LEGACY_SERVER_PATHS === "true";
export type NavKey = "dashboard" | "bidding" | "jobs" | "jobfiles" | "calendar" | "reports" | "settings";

export type WorkerInput = {
  name: string;
  wage_per_hour: string;
  hours: string;
};
export type PricingPolicy = "auto" | "sell" | "list" | "net" | "cost";
export type BiddingWorkspaceDraft = {
  project_name: string;
  pricing_path: string;
  pricing_sheet: string;
  pricing_policy: PricingPolicy;
  building_height: string;
  roof_area: string;
  perimeter: string;
  roof_length: string;
  roof_width: string;
  num_corners: string;
  preferred_material: string;
  selected_profile_id: string;
  selected_worker_preset_id: string;
  selected_saved_worker_id: string;
  workers: WorkerInput[];
  has_manual_perimeter_override: boolean;
};
export type WorkerPresetWorker = {
  name: string;
  wage_per_hour: number;
  hours: number;
};
export type WorkerPreset = {
  preset_id: string;
  name: string;
  workers: WorkerPresetWorker[];
  created_at: string;
  updated_at: string;
};
export type WorkerPresetLibrary = {
  presets: WorkerPreset[];
};
export type SavedWorker = {
  worker_id: string;
  name: string;
  wage_per_hour: number;
  hours: number;
  created_at: string;
  updated_at: string;
};
export type SavedWorkerLibrary = {
  workers: SavedWorker[];
};
export type EditorMode = "closed" | "create" | "edit";

export type CalendarViewMode = "month" | "week" | "day";
type AlertLevel = "none" | "warning" | "overdue";

type JobsBoardColumnKey = Exclude<keyof JobsBoardResponse, "user_id">;
export type WorkflowAlertSettings = {
  scheduled_to_start_days: number;
  in_progress_to_inspection_days: number;
  inspection_to_completed_days: number;
  completed_to_invoiced_days: number;
  warning_lead_days: number;
};
export type WorkflowAlertSettingsField = keyof WorkflowAlertSettings;
export type WorkflowAlertSettingsForm = Record<WorkflowAlertSettingsField, string>;
type WorkflowAlertJob = Pick<
  DashboardJobItem,
  "status" | "scheduled_date" | "start_date" | "completion_date"
>;
export type BiddingProfileRoundingMode = "none" | "nearest" | "up" | "down";
type BiddingCustomPricingAdjustment = {
  adjustment_id: string;
  name: string;
  mode: "$" | "%";
  value: number;
};
type BiddingCustomPricingAdjustmentForm = {
  adjustment_id: string;
  name: string;
  mode: "$" | "%";
  value: string;
};
export type BiddingProfileSettings = {
  material_markup_pct: number;
  labor_markup_pct: number;
  overhead_pct: number;
  profit_pct: number;
  commission_amount: number;
  tools_rental_amount: number;
  tools_rental_type: "$" | "%";
  shipping_amount: number;
  use_tax_pct: number;
  minimum_bid_amount: number;
  rounding_increment: number;
  rounding_mode: BiddingProfileRoundingMode;
  custom_pricing_adjustments: BiddingCustomPricingAdjustment[];
};
export type BiddingProfileFormField =
  | "material_markup_pct"
  | "labor_markup_pct"
  | "overhead_pct"
  | "profit_pct"
  | "commission_amount"
  | "tools_rental_amount"
  | "tools_rental_type"
  | "shipping_amount"
  | "use_tax_pct"
  | "minimum_bid_amount"
  | "rounding_increment"
  | "rounding_mode";
export type BiddingProfileForm = Record<BiddingProfileFormField, string>;
export type NamedBiddingProfile = {
  profile_id: string;
  name: string;
  settings: BiddingProfileSettings;
  created_at: string;
  updated_at: string;
};
export type BiddingProfileLibrary = {
  active_profile_id: string;
  profiles: NamedBiddingProfile[];
};

const WORKFLOW_ALERT_SETTINGS_STORAGE_PREFIX = "lightningbid.workflow_alert_settings.v1.user";
const BIDDING_PROFILES_STORAGE_PREFIX = "lightningbid.bidding_profiles.v1.user";
const LEGACY_BIDDING_PROFILE_STORAGE_PREFIX = "lightningbid.bidding_profile.v1.user";
const WORKER_PRESETS_STORAGE_PREFIX = "lightningbid.worker_presets.v1.user";
const SAVED_WORKERS_STORAGE_PREFIX = "lightningbid.saved_workers.v1.user";
const DEFAULT_PRICING_FILE_STORAGE_PREFIX = "lightningbid.default_pricing_file.v1.user";
const DEFAULT_WORKFLOW_ALERT_SETTINGS: WorkflowAlertSettings = {
  scheduled_to_start_days: 1,
  in_progress_to_inspection_days: 3,
  inspection_to_completed_days: 2,
  completed_to_invoiced_days: 7,
  warning_lead_days: 1,
};
const DEFAULT_BIDDING_PROFILE_SETTINGS: BiddingProfileSettings = {
  material_markup_pct: 0,
  labor_markup_pct: 20,
  overhead_pct: 10,
  profit_pct: 10,
  commission_amount: 0,
  tools_rental_amount: 0,
  tools_rental_type: "$",
  shipping_amount: 0,
  use_tax_pct: 0,
  minimum_bid_amount: 0,
  rounding_increment: 100,
  rounding_mode: "nearest",
  custom_pricing_adjustments: [],
};
const DEFAULT_BIDDING_PROFILE_NAME = "Default";
const DEFAULT_WORKER_PRESET_NAME = "Crew Preset";
export const EMPTY_WORKER_INPUT: WorkerInput = { name: "", wage_per_hour: "", hours: "" };

export const workflowAlertSettingFields: Array<{
  key: WorkflowAlertSettingsField;
  label: string;
  description: string;
  min: number;
  max: number;
}> = [
  {
    key: "scheduled_to_start_days",
    label: "Scheduled to In Progress",
    description: "Warn when a scheduled job has not started within this many days.",
    min: 0,
    max: 60,
  },
  {
    key: "in_progress_to_inspection_days",
    label: "In Progress to Inspection",
    description: "Warn when a job remains in progress past this many days.",
    min: 0,
    max: 120,
  },
  {
    key: "inspection_to_completed_days",
    label: "Inspection to Completed",
    description: "Warn when inspection is not closed out within this many days.",
    min: 0,
    max: 60,
  },
  {
    key: "completed_to_invoiced_days",
    label: "Completed to Invoiced",
    description: "Warn when completed work is not invoiced within this many days.",
    min: 0,
    max: 180,
  },
  {
    key: "warning_lead_days",
    label: "Warning Lead Time",
    description: "Show a warning this many days before each overdue threshold.",
    min: 0,
    max: 30,
  },
];
export const jobsBoardColumns: Array<{
  key: JobsBoardColumnKey;
  label: string;
  emptyText: string;
  actionType?: "approve" | "advance";
  actionLabel?: string;
  nextStatus?: JobBoardStatus;
}> = [
  {
    key: "awaiting_approval",
    label: "Awaiting Approval",
    emptyText: "No jobs awaiting approval.",
    actionType: "approve",
    actionLabel: "Approve & Schedule",
    nextStatus: "scheduled",
  },
  {
    key: "scheduled",
    label: "Scheduled",
    emptyText: "No scheduled jobs.",
    actionType: "advance",
    actionLabel: "Move to In Progress",
    nextStatus: "in_progress",
  },
  {
    key: "in_progress",
    label: "In Progress",
    emptyText: "No jobs in progress.",
    actionType: "advance",
    actionLabel: "Move to Inspection",
    nextStatus: "inspection",
  },
  {
    key: "inspection",
    label: "Inspection",
    emptyText: "No jobs awaiting inspection.",
    actionType: "advance",
    actionLabel: "Mark Completed",
    nextStatus: "completed",
  },
  {
    key: "completed",
    label: "Completed",
    emptyText: "No completed jobs awaiting invoicing.",
    actionType: "advance",
    actionLabel: "Mark Invoiced",
    nextStatus: "invoiced",
  },
  {
    key: "invoiced",
    label: "Invoiced",
    emptyText: "No invoiced jobs yet.",
  },
];
function alertSettingsStorageKey(userId: number): string {
  return `${WORKFLOW_ALERT_SETTINGS_STORAGE_PREFIX}.${userId}`;
}

export function alertSettingsToFormValues(settings: WorkflowAlertSettings): WorkflowAlertSettingsForm {
  return {
    scheduled_to_start_days: String(settings.scheduled_to_start_days),
    in_progress_to_inspection_days: String(settings.in_progress_to_inspection_days),
    inspection_to_completed_days: String(settings.inspection_to_completed_days),
    completed_to_invoiced_days: String(settings.completed_to_invoiced_days),
    warning_lead_days: String(settings.warning_lead_days),
  };
}

function parseAlertSettingValue(raw: unknown, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.max(0, Math.floor(parsed));
}

function normalizeWorkflowAlertSettings(raw: unknown): WorkflowAlertSettings {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_WORKFLOW_ALERT_SETTINGS;
  }

  const value = raw as Partial<Record<WorkflowAlertSettingsField, unknown>>;
  return {
    scheduled_to_start_days: parseAlertSettingValue(
      value.scheduled_to_start_days,
      DEFAULT_WORKFLOW_ALERT_SETTINGS.scheduled_to_start_days,
    ),
    in_progress_to_inspection_days: parseAlertSettingValue(
      value.in_progress_to_inspection_days,
      DEFAULT_WORKFLOW_ALERT_SETTINGS.in_progress_to_inspection_days,
    ),
    inspection_to_completed_days: parseAlertSettingValue(
      value.inspection_to_completed_days,
      DEFAULT_WORKFLOW_ALERT_SETTINGS.inspection_to_completed_days,
    ),
    completed_to_invoiced_days: parseAlertSettingValue(
      value.completed_to_invoiced_days,
      DEFAULT_WORKFLOW_ALERT_SETTINGS.completed_to_invoiced_days,
    ),
    warning_lead_days: parseAlertSettingValue(
      value.warning_lead_days,
      DEFAULT_WORKFLOW_ALERT_SETTINGS.warning_lead_days,
    ),
  };
}

export function readWorkflowAlertSettings(userId: number): WorkflowAlertSettings {
  try {
    const raw = window.localStorage.getItem(alertSettingsStorageKey(userId));
    if (!raw) {
      return DEFAULT_WORKFLOW_ALERT_SETTINGS;
    }
    return normalizeWorkflowAlertSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_WORKFLOW_ALERT_SETTINGS;
  }
}

export function writeWorkflowAlertSettings(userId: number, settings: WorkflowAlertSettings): void {
  try {
    window.localStorage.setItem(
      alertSettingsStorageKey(userId),
      JSON.stringify(normalizeWorkflowAlertSettings(settings)),
    );
  } catch {
    // Keep silent; alert settings can still be used for the current session.
  }
}

function defaultPricingFileStorageKey(userId: number): string {
  return `${DEFAULT_PRICING_FILE_STORAGE_PREFIX}.${userId}`;
}

export function readDefaultPricingFilePath(userId: number): string {
  if (!LEGACY_SERVER_PATHS_ENABLED) return "";
  try {
    const raw = window.localStorage.getItem(defaultPricingFileStorageKey(userId));
    if (!raw) {
      return "";
    }
    const parsed = JSON.parse(raw) as { pricing_file_path?: unknown };
    if (typeof parsed.pricing_file_path !== "string") {
      return "";
    }
    return parsed.pricing_file_path.trim();
  } catch {
    return "";
  }
}

export function writeDefaultPricingFilePath(userId: number, pricingFilePath: string): void {
  try {
    const normalized = pricingFilePath.trim();
    if (!normalized) {
      window.localStorage.removeItem(defaultPricingFileStorageKey(userId));
      return;
    }
    window.localStorage.setItem(
      defaultPricingFileStorageKey(userId),
      JSON.stringify({ pricing_file_path: normalized }),
    );
  } catch {
    // Keep silent; this setting is convenience only.
  }
}

export function workflowAlertLevelClass(level: AlertLevel): string {
  return level === "none" ? "" : ` sla-${level}`;
}

export function workflowAlertLabel(level: AlertLevel): string {
  if (level === "overdue") {
    return "SLA Overdue";
  }
  if (level === "warning") {
    return "SLA Warning";
  }
  return "";
}

export function workflowAlertBaseDate(job: WorkflowAlertJob): string | null {
  if (job.status === "scheduled") {
    return normalizeJobDate(job.scheduled_date);
  }
  if (job.status === "in_progress") {
    return normalizeJobDate(job.start_date) ?? normalizeJobDate(job.scheduled_date);
  }
  if (job.status === "inspection") {
    return normalizeJobDate(job.completion_date) ?? normalizeJobDate(job.start_date);
  }
  if (job.status === "completed") {
    return normalizeJobDate(job.completion_date);
  }
  return null;
}

function workflowAlertThresholdDays(status: string, settings: WorkflowAlertSettings): number | null {
  if (status === "scheduled") {
    return settings.scheduled_to_start_days;
  }
  if (status === "in_progress") {
    return settings.in_progress_to_inspection_days;
  }
  if (status === "inspection") {
    return settings.inspection_to_completed_days;
  }
  if (status === "completed") {
    return settings.completed_to_invoiced_days;
  }
  return null;
}
export function evaluateWorkflowAlert(
  job: WorkflowAlertJob,
  settings: WorkflowAlertSettings,
  now: Date = new Date(),
): AlertLevel {
  const thresholdDays = workflowAlertThresholdDays(job.status, settings);
  if (thresholdDays === null) {
    return "none";
  }

  const baseDate = workflowAlertBaseDate(job);
  if (!baseDate) {
    return "none";
  }

  const elapsedDays = daysBetween(fromIsoDate(baseDate), now);
  if (elapsedDays >= thresholdDays) {
    return "overdue";
  }

  const warningThreshold = Math.max(0, thresholdDays - settings.warning_lead_days);
  if (elapsedDays >= warningThreshold) {
    return "warning";
  }

  return "none";
}

function biddingProfilesStorageKey(userId: number): string {
  return `${BIDDING_PROFILES_STORAGE_PREFIX}.${userId}`;
}

function legacyBiddingProfileStorageKey(userId: number): string {
  return `${LEGACY_BIDDING_PROFILE_STORAGE_PREFIX}.${userId}`;
}

function createProfileId(): string {
  return `profile_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createCustomAdjustmentId(): string {
  return `adj_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeProfileName(value: string): string {
  const trimmed = value.trim();
  return trimmed || DEFAULT_BIDDING_PROFILE_NAME;
}

export function buildNamedProfile(name: string, settings: BiddingProfileSettings): NamedBiddingProfile {
  const now = new Date().toISOString();
  return {
    profile_id: createProfileId(),
    name: normalizeProfileName(name),
    settings: normalizeBiddingProfile(settings),
    created_at: now,
    updated_at: now,
  };
}

export function biddingProfileToFormValues(settings: BiddingProfileSettings): BiddingProfileForm {
  return {
    material_markup_pct: String(settings.material_markup_pct),
    labor_markup_pct: String(settings.labor_markup_pct),
    overhead_pct: String(settings.overhead_pct),
    profit_pct: String(settings.profit_pct),
    commission_amount: String(settings.commission_amount),
    tools_rental_amount: String(settings.tools_rental_amount),
    tools_rental_type: settings.tools_rental_type,
    shipping_amount: String(settings.shipping_amount),
    use_tax_pct: String(settings.use_tax_pct),
    minimum_bid_amount: String(settings.minimum_bid_amount),
    rounding_increment: String(settings.rounding_increment),
    rounding_mode: settings.rounding_mode,
  };
}

function parseNumberWithFallback(raw: unknown, fallback: number): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return parsed;
}

function normalizeBiddingProfile(raw: unknown): BiddingProfileSettings {
  if (!raw || typeof raw !== "object") {
    return DEFAULT_BIDDING_PROFILE_SETTINGS;
  }

  const value = raw as Partial<{
    material_markup_pct: unknown;
    labor_markup_pct: unknown;
    overhead_pct: unknown;
    profit_pct: unknown;
    commission_amount: unknown;
    tools_rental_amount: unknown;
    tools_rental_type: unknown;
    shipping_amount: unknown;
    use_tax_pct: unknown;
    minimum_bid_amount: unknown;
    rounding_increment: unknown;
    rounding_mode: unknown;
    custom_pricing_adjustments: unknown;
  }>;
  const toolsRentalType = value.tools_rental_type === "%" ? "%" : "$";
  const roundingMode = (() => {
    if (value.rounding_mode === "nearest" || value.rounding_mode === "up" || value.rounding_mode === "down") {
      return value.rounding_mode;
    }
    return "none";
  })();
  const customAdjustmentsRaw = Array.isArray(value.custom_pricing_adjustments)
    ? value.custom_pricing_adjustments
    : [];
  const customPricingAdjustments: BiddingCustomPricingAdjustment[] = customAdjustmentsRaw
    .map((candidate) => {
      if (!candidate || typeof candidate !== "object") {
        return null;
      }
      const parsed = candidate as Partial<{
        adjustment_id: unknown;
        name: unknown;
        mode: unknown;
        value: unknown;
      }>;
      const name = String(parsed.name ?? "").trim();
      if (!name) {
        return null;
      }
      const numericValue = parseNumberWithFallback(parsed.value, 0);
      const mode = parsed.mode === "%" ? "%" : "$";
      const adjustmentId =
        typeof parsed.adjustment_id === "string" && parsed.adjustment_id.trim()
          ? parsed.adjustment_id.trim()
          : createCustomAdjustmentId();
      return {
        adjustment_id: adjustmentId,
        name,
        mode,
        value: Math.max(0, numericValue),
      } satisfies BiddingCustomPricingAdjustment;
    })
    .filter((value): value is BiddingCustomPricingAdjustment => value !== null);

  return {
    material_markup_pct: parseNumberWithFallback(
      value.material_markup_pct,
      DEFAULT_BIDDING_PROFILE_SETTINGS.material_markup_pct,
    ),
    labor_markup_pct: parseNumberWithFallback(
      value.labor_markup_pct,
      DEFAULT_BIDDING_PROFILE_SETTINGS.labor_markup_pct,
    ),
    overhead_pct: parseNumberWithFallback(
      value.overhead_pct,
      DEFAULT_BIDDING_PROFILE_SETTINGS.overhead_pct,
    ),
    profit_pct: parseNumberWithFallback(
      value.profit_pct,
      DEFAULT_BIDDING_PROFILE_SETTINGS.profit_pct,
    ),
    commission_amount: parseNumberWithFallback(
      value.commission_amount,
      DEFAULT_BIDDING_PROFILE_SETTINGS.commission_amount,
    ),
    tools_rental_amount: parseNumberWithFallback(
      value.tools_rental_amount,
      DEFAULT_BIDDING_PROFILE_SETTINGS.tools_rental_amount,
    ),
    tools_rental_type: toolsRentalType,
    shipping_amount: parseNumberWithFallback(
      value.shipping_amount,
      DEFAULT_BIDDING_PROFILE_SETTINGS.shipping_amount,
    ),
    use_tax_pct: parseNumberWithFallback(
      value.use_tax_pct,
      DEFAULT_BIDDING_PROFILE_SETTINGS.use_tax_pct,
    ),
    minimum_bid_amount: Math.max(
      0,
      parseNumberWithFallback(
        value.minimum_bid_amount,
        DEFAULT_BIDDING_PROFILE_SETTINGS.minimum_bid_amount,
      ),
    ),
    rounding_increment: Math.max(
      0,
      parseNumberWithFallback(
        value.rounding_increment,
        DEFAULT_BIDDING_PROFILE_SETTINGS.rounding_increment,
      ),
    ),
    rounding_mode: roundingMode,
    custom_pricing_adjustments: customPricingAdjustments,
  };
}

function settingsToCustomAdjustmentForms(
  settings: BiddingProfileSettings,
): BiddingCustomPricingAdjustmentForm[] {
  return settings.custom_pricing_adjustments.map((item) => ({
    adjustment_id: item.adjustment_id,
    name: item.name,
    mode: item.mode,
    value: String(item.value),
  }));
}

function defaultBiddingProfileLibrary(): BiddingProfileLibrary {
  const profile = buildNamedProfile(DEFAULT_BIDDING_PROFILE_NAME, DEFAULT_BIDDING_PROFILE_SETTINGS);
  return {
    active_profile_id: profile.profile_id,
    profiles: [profile],
  };
}

export function normalizeBiddingProfileLibrary(raw: unknown): BiddingProfileLibrary {
  if (!raw || typeof raw !== "object") {
    return defaultBiddingProfileLibrary();
  }

  const parsed = raw as {
    active_profile_id?: unknown;
    profiles?: Array<{
      profile_id?: unknown;
      name?: unknown;
      settings?: unknown;
      created_at?: unknown;
      updated_at?: unknown;
    }>;
  };

  const normalizedProfiles: NamedBiddingProfile[] = [];
  const seenIds = new Set<string>();
  for (const candidate of parsed.profiles ?? []) {
    if (!candidate || typeof candidate !== "object") {
      continue;
    }

    const profileId =
      typeof candidate.profile_id === "string" && candidate.profile_id.trim()
        ? candidate.profile_id.trim()
        : createProfileId();
    if (seenIds.has(profileId)) {
      continue;
    }
    seenIds.add(profileId);

    normalizedProfiles.push({
      profile_id: profileId,
      name: normalizeProfileName(typeof candidate.name === "string" ? candidate.name : ""),
      settings: normalizeBiddingProfile(candidate.settings),
      created_at:
        typeof candidate.created_at === "string" && candidate.created_at.trim()
          ? candidate.created_at
          : new Date().toISOString(),
      updated_at:
        typeof candidate.updated_at === "string" && candidate.updated_at.trim()
          ? candidate.updated_at
          : new Date().toISOString(),
    });
  }

  if (normalizedProfiles.length === 0) {
    return defaultBiddingProfileLibrary();
  }

  const activeProfileId =
    typeof parsed.active_profile_id === "string" && parsed.active_profile_id.trim()
      ? parsed.active_profile_id.trim()
      : normalizedProfiles[0].profile_id;

  const activeExists = normalizedProfiles.some((profile) => profile.profile_id === activeProfileId);
  return {
    active_profile_id: activeExists ? activeProfileId : normalizedProfiles[0].profile_id,
    profiles: normalizedProfiles,
  };
}

export function getActiveBiddingProfile(library: BiddingProfileLibrary): NamedBiddingProfile {
  const active = library.profiles.find((profile) => profile.profile_id === library.active_profile_id);
  return active ?? library.profiles[0];
}

function readLegacyBiddingProfile(userId: number): BiddingProfileSettings | null {
  try {
    const raw = window.localStorage.getItem(legacyBiddingProfileStorageKey(userId));
    if (!raw) {
      return null;
    }
    return normalizeBiddingProfile(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function readBiddingProfileLibrary(userId: number): BiddingProfileLibrary {
  try {
    const raw = window.localStorage.getItem(biddingProfilesStorageKey(userId));
    if (raw) {
      return normalizeBiddingProfileLibrary(JSON.parse(raw));
    }
  } catch {
    // Fall through to migration/default.
  }

  const legacy = readLegacyBiddingProfile(userId);
  if (legacy) {
    const migrated = {
      active_profile_id: "migrated_default",
      profiles: [
        {
          profile_id: "migrated_default",
          name: DEFAULT_BIDDING_PROFILE_NAME,
          settings: legacy,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      ],
    };
    const normalized = normalizeBiddingProfileLibrary(migrated);
    writeBiddingProfileLibrary(userId, normalized);
    return normalized;
  }

  return defaultBiddingProfileLibrary();
}

export function writeBiddingProfileLibrary(userId: number, library: BiddingProfileLibrary): void {
  try {
    window.localStorage.setItem(
      biddingProfilesStorageKey(userId),
      JSON.stringify(normalizeBiddingProfileLibrary(library)),
    );
  } catch {
    // Keep silent; local persistence is a convenience only.
  }
}

function workerPresetsStorageKey(userId: number): string {
  return `${WORKER_PRESETS_STORAGE_PREFIX}.${userId}`;
}

export function createWorkerPresetId(): string {
  return `preset_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function normalizeWorkerPresetName(value: string): string {
  const trimmed = value.trim();
  return trimmed || DEFAULT_WORKER_PRESET_NAME;
}

export function workerPresetWorkersToInputRows(workers: WorkerPresetWorker[]): WorkerInput[] {
  if (workers.length === 0) {
    return [{ ...EMPTY_WORKER_INPUT }];
  }
  return workers.map((worker) => ({
    name: worker.name,
    wage_per_hour: String(worker.wage_per_hour),
    hours: String(worker.hours),
  }));
}

export function workerInputRowsToPresetWorkers(workers: WorkerInput[]): WorkerPresetWorker[] {
  return workers
    .map((worker) => ({
      name: worker.name.trim(),
      wage_per_hour: toNumber(worker.wage_per_hour) ?? 0,
      hours: toNumber(worker.hours) ?? 0,
    }))
    .filter((worker) => worker.name.length > 0);
}

function normalizeWorkerPresetWorkers(raw: unknown): WorkerPresetWorker[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  return raw
    .map((candidate) => {
      if (!candidate || typeof candidate !== "object") {
        return null;
      }
      const parsed = candidate as Partial<{
        name: unknown;
        wage_per_hour: unknown;
        hours: unknown;
      }>;
      const name = String(parsed.name ?? "").trim();
      if (!name) {
        return null;
      }
      return {
        name,
        wage_per_hour: Math.max(0, parseNumberWithFallback(parsed.wage_per_hour, 0)),
        hours: Math.max(0, parseNumberWithFallback(parsed.hours, 0)),
      } satisfies WorkerPresetWorker;
    })
    .filter((worker): worker is WorkerPresetWorker => worker !== null);
}

export function normalizeWorkerPresetLibrary(raw: unknown): WorkerPresetLibrary {
  if (!raw || typeof raw !== "object") {
    return { presets: [] };
  }

  const parsed = raw as {
    presets?: Array<{
      preset_id?: unknown;
      name?: unknown;
      workers?: unknown;
      created_at?: unknown;
      updated_at?: unknown;
    }>;
  };

  const presets: WorkerPreset[] = [];
  const seenIds = new Set<string>();
  for (const candidate of parsed.presets ?? []) {
    if (!candidate || typeof candidate !== "object") {
      continue;
    }
    const workers = normalizeWorkerPresetWorkers(candidate.workers);
    if (workers.length === 0) {
      continue;
    }
    const presetId =
      typeof candidate.preset_id === "string" && candidate.preset_id.trim()
        ? candidate.preset_id.trim()
        : createWorkerPresetId();
    if (seenIds.has(presetId)) {
      continue;
    }
    seenIds.add(presetId);
    presets.push({
      preset_id: presetId,
      name: normalizeWorkerPresetName(typeof candidate.name === "string" ? candidate.name : ""),
      workers,
      created_at:
        typeof candidate.created_at === "string" && candidate.created_at.trim()
          ? candidate.created_at
          : new Date().toISOString(),
      updated_at:
        typeof candidate.updated_at === "string" && candidate.updated_at.trim()
          ? candidate.updated_at
          : new Date().toISOString(),
    });
  }

  return { presets };
}

export function readWorkerPresetLibrary(userId: number): WorkerPresetLibrary {
  try {
    const raw = window.localStorage.getItem(workerPresetsStorageKey(userId));
    if (!raw) {
      return { presets: [] };
    }
    return normalizeWorkerPresetLibrary(JSON.parse(raw));
  } catch {
    return { presets: [] };
  }
}

export function writeWorkerPresetLibrary(userId: number, library: WorkerPresetLibrary): void {
  try {
    window.localStorage.setItem(
      workerPresetsStorageKey(userId),
      JSON.stringify(normalizeWorkerPresetLibrary(library)),
    );
  } catch {
    // Keep silent; local persistence is a convenience only.
  }
}

function savedWorkersStorageKey(userId: number): string {
  return `${SAVED_WORKERS_STORAGE_PREFIX}.${userId}`;
}

export function createSavedWorkerId(): string {
  return `worker_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeSavedWorkerName(value: string): string {
  return value.trim();
}

export function normalizeSavedWorkerLibrary(raw: unknown): SavedWorkerLibrary {
  if (!raw || typeof raw !== "object") {
    return { workers: [] };
  }

  const parsed = raw as {
    workers?: Array<{
      worker_id?: unknown;
      name?: unknown;
      wage_per_hour?: unknown;
      hours?: unknown;
      created_at?: unknown;
      updated_at?: unknown;
    }>;
  };

  const workers: SavedWorker[] = [];
  const seenIds = new Set<string>();
  for (const candidate of parsed.workers ?? []) {
    if (!candidate || typeof candidate !== "object") {
      continue;
    }
    const name = normalizeSavedWorkerName(String(candidate.name ?? ""));
    if (!name) {
      continue;
    }
    const workerId =
      typeof candidate.worker_id === "string" && candidate.worker_id.trim()
        ? candidate.worker_id.trim()
        : createSavedWorkerId();
    if (seenIds.has(workerId)) {
      continue;
    }
    seenIds.add(workerId);
    workers.push({
      worker_id: workerId,
      name,
      wage_per_hour: Math.max(0, parseNumberWithFallback(candidate.wage_per_hour, 0)),
      hours: Math.max(0, parseNumberWithFallback(candidate.hours, 0)),
      created_at:
        typeof candidate.created_at === "string" && candidate.created_at.trim()
          ? candidate.created_at
          : new Date().toISOString(),
      updated_at:
        typeof candidate.updated_at === "string" && candidate.updated_at.trim()
          ? candidate.updated_at
          : new Date().toISOString(),
    });
  }

  return { workers };
}

export function readSavedWorkerLibrary(userId: number): SavedWorkerLibrary {
  try {
    const raw = window.localStorage.getItem(savedWorkersStorageKey(userId));
    if (!raw) {
      return { workers: [] };
    }
    return normalizeSavedWorkerLibrary(JSON.parse(raw));
  } catch {
    return { workers: [] };
  }
}

export function writeSavedWorkerLibrary(userId: number, library: SavedWorkerLibrary): void {
  try {
    window.localStorage.setItem(
      savedWorkersStorageKey(userId),
      JSON.stringify(normalizeSavedWorkerLibrary(library)),
    );
  } catch {
    // Keep silent; local persistence is a convenience only.
  }
}

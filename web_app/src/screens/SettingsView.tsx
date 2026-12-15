import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { verifyPassword } from "../api/client";
import { toNumber } from "../shared/format";
import { getNativeFilePath, pickExcelFilePathFromDesktop } from "../shared/files";
import { LEGACY_SERVER_PATHS_ENABLED, WorkerInput, WorkerPresetWorker, WorkerPreset, WorkerPresetLibrary, SavedWorker, SavedWorkerLibrary, EditorMode, WorkflowAlertSettings, WorkflowAlertSettingsField, WorkflowAlertSettingsForm, BiddingProfileRoundingMode, BiddingProfileSettings, BiddingProfileFormField, BiddingProfileForm, BiddingProfileLibrary, EMPTY_WORKER_INPUT, workflowAlertSettingFields, alertSettingsToFormValues, readWorkflowAlertSettings, writeWorkflowAlertSettings, readDefaultPricingFilePath, writeDefaultPricingFilePath, normalizeProfileName, buildNamedProfile, biddingProfileToFormValues, normalizeBiddingProfileLibrary, getActiveBiddingProfile, readBiddingProfileLibrary, writeBiddingProfileLibrary, createWorkerPresetId, normalizeWorkerPresetName, workerPresetWorkersToInputRows, workerInputRowsToPresetWorkers, normalizeWorkerPresetLibrary, readWorkerPresetLibrary, writeWorkerPresetLibrary, createSavedWorkerId, normalizeSavedWorkerLibrary, readSavedWorkerLibrary, writeSavedWorkerLibrary } from "../shared/preferences";

export function SettingsView({ userId, username }: { userId: number; username: string }) {
  const defaultPricingPickerRef = useRef<HTMLInputElement | null>(null);
  const [profileLibrary, setProfileLibrary] = useState<BiddingProfileLibrary>(() => readBiddingProfileLibrary(userId));
  const [profileForm, setProfileForm] = useState<BiddingProfileForm>(() => {
    const library = readBiddingProfileLibrary(userId);
    return biddingProfileToFormValues(getActiveBiddingProfile(library).settings);
  });
  const [profileNameInput, setProfileNameInput] = useState<string>(() => {
    const library = readBiddingProfileLibrary(userId);
    return getActiveBiddingProfile(library).name;
  });
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [isSettingsUnlocked, setIsSettingsUnlocked] = useState(false);
  const [settingsPassword, setSettingsPassword] = useState("");
  const [settingsBusy, setSettingsBusy] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [alertSettings, setAlertSettings] = useState<WorkflowAlertSettings>(() => readWorkflowAlertSettings(userId));
  const [alertForm, setAlertForm] = useState<WorkflowAlertSettingsForm>(() =>
    alertSettingsToFormValues(readWorkflowAlertSettings(userId)),
  );
  const [alertsError, setAlertsError] = useState<string | null>(null);
  const [alertsMessage, setAlertsMessage] = useState<string | null>(null);

  const [workerPresetLibrary, setWorkerPresetLibrary] = useState<WorkerPresetLibrary>(() =>
    readWorkerPresetLibrary(userId),
  );
  const [workerPresetEditorMode, setWorkerPresetEditorMode] = useState<EditorMode>("closed");
  const [selectedWorkerPresetId, setSelectedWorkerPresetId] = useState<string>("");
  const [workerPresetNameInput, setWorkerPresetNameInput] = useState<string>("");
  const [workerPresetWorkers, setWorkerPresetWorkers] = useState<WorkerInput[]>([{ ...EMPTY_WORKER_INPUT }]);
  const [workerPresetError, setWorkerPresetError] = useState<string | null>(null);
  const [workerPresetMessage, setWorkerPresetMessage] = useState<string | null>(null);
  const [savedWorkerLibrary, setSavedWorkerLibrary] = useState<SavedWorkerLibrary>(() =>
    readSavedWorkerLibrary(userId),
  );
  const [savedWorkerEditorMode, setSavedWorkerEditorMode] = useState<EditorMode>("closed");
  const [selectedSavedWorkerId, setSelectedSavedWorkerId] = useState<string>("");
  const [savedWorkerForm, setSavedWorkerForm] = useState<WorkerInput>({ ...EMPTY_WORKER_INPUT });
  const [savedWorkerError, setSavedWorkerError] = useState<string | null>(null);
  const [savedWorkerMessage, setSavedWorkerMessage] = useState<string | null>(null);
  const [defaultPricingPath, setDefaultPricingPath] = useState<string>(() => readDefaultPricingFilePath(userId));
  const [defaultPricingError, setDefaultPricingError] = useState<string | null>(null);
  const [defaultPricingMessage, setDefaultPricingMessage] = useState<string | null>(null);

  useEffect(() => {
    const library = readBiddingProfileLibrary(userId);
    const active = getActiveBiddingProfile(library);
    setProfileLibrary(library);
    setProfileForm(biddingProfileToFormValues(active.settings));
    setProfileNameInput(active.name);
    setProfileMessage(null);
    setProfileError(null);

    const nextAlerts = readWorkflowAlertSettings(userId);
    setAlertSettings(nextAlerts);
    setAlertForm(alertSettingsToFormValues(nextAlerts));
    setIsSettingsUnlocked(false);
    setSettingsPassword("");
    setSettingsBusy(false);
    setSettingsError(null);
    setAlertsError(null);
    setAlertsMessage(null);

    const presets = readWorkerPresetLibrary(userId);
    setWorkerPresetLibrary(presets);
    if (presets.presets.length > 0) {
      const firstPreset = presets.presets[0];
      setSelectedWorkerPresetId(firstPreset.preset_id);
      setWorkerPresetNameInput(firstPreset.name);
      setWorkerPresetWorkers(workerPresetWorkersToInputRows(firstPreset.workers));
    } else {
      setSelectedWorkerPresetId("");
      setWorkerPresetNameInput("");
      setWorkerPresetWorkers([{ ...EMPTY_WORKER_INPUT }]);
    }
    setWorkerPresetError(null);
    setWorkerPresetMessage(null);
    setWorkerPresetEditorMode("closed");

    const savedWorkers = readSavedWorkerLibrary(userId);
    setSavedWorkerLibrary(savedWorkers);
    if (savedWorkers.workers.length > 0) {
      const firstWorker = savedWorkers.workers[0];
      setSelectedSavedWorkerId(firstWorker.worker_id);
      setSavedWorkerForm({
        name: firstWorker.name,
        wage_per_hour: String(firstWorker.wage_per_hour),
        hours: String(firstWorker.hours),
      });
    } else {
      setSelectedSavedWorkerId("");
      setSavedWorkerForm({ ...EMPTY_WORKER_INPUT });
    }
    setSavedWorkerError(null);
    setSavedWorkerMessage(null);
    setSavedWorkerEditorMode("closed");
    setDefaultPricingPath(readDefaultPricingFilePath(userId));
    setDefaultPricingError(null);
    setDefaultPricingMessage(null);
  }, [userId]);

  const setProfileField = (key: BiddingProfileFormField, value: string) => {
    setProfileForm((prev) => ({
      ...prev,
      [key]: value,
    }));
    setProfileError(null);
    setProfileMessage(null);
  };

  const switchActiveProfile = (profileId: string) => {
    const next = normalizeBiddingProfileLibrary({
      ...profileLibrary,
      active_profile_id: profileId,
    });
    setProfileLibrary(next);
    writeBiddingProfileLibrary(userId, next);
    const active = getActiveBiddingProfile(next);
    setProfileForm(biddingProfileToFormValues(active.settings));
    setProfileNameInput(active.name);
    setProfileError(null);
    setProfileMessage(`Active profile: ${active.name}.`);
  };

  const parseProfileFormSettings = (): BiddingProfileSettings | null => {
    const parseField = (value: string, label: string, min: number, max?: number): number | null => {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) {
        setProfileError(`${label} must be a valid number.`);
        return null;
      }
      if (parsed < min) {
        setProfileError(`${label} must be at least ${min}.`);
        return null;
      }
      if (typeof max === "number" && parsed > max) {
        setProfileError(`${label} must be at most ${max}.`);
        return null;
      }
      return parsed;
    };

    const active = getActiveBiddingProfile(profileLibrary);
    const materialMarkup = parseField(profileForm.material_markup_pct, "Material markup", 0, 300);
    if (materialMarkup === null) {
      return null;
    }
    const laborMarkup = parseField(profileForm.labor_markup_pct, "Labor markup", 0, 200);
    if (laborMarkup === null) {
      return null;
    }
    const overhead = parseField(profileForm.overhead_pct, "Overhead", 0, 200);
    if (overhead === null) {
      return null;
    }
    const profit = parseField(profileForm.profit_pct, "Profit", 0, 300);
    if (profit === null) {
      return null;
    }
    const commission = parseField(profileForm.commission_amount, "Commission", 0);
    if (commission === null) {
      return null;
    }
    const toolsRental = parseField(profileForm.tools_rental_amount, "Tools/Rental amount", 0);
    if (toolsRental === null) {
      return null;
    }
    const shipping = parseField(profileForm.shipping_amount, "Shipping amount", 0);
    if (shipping === null) {
      return null;
    }
    const useTax = parseField(profileForm.use_tax_pct, "Use tax", 0, 100);
    if (useTax === null) {
      return null;
    }
    const minimumBid = parseField(profileForm.minimum_bid_amount, "Minimum bid floor", 0);
    if (minimumBid === null) {
      return null;
    }
    const roundingIncrement = parseField(profileForm.rounding_increment, "Rounding increment", 0);
    if (roundingIncrement === null) {
      return null;
    }
    const roundingMode: BiddingProfileRoundingMode =
      profileForm.rounding_mode === "nearest" || profileForm.rounding_mode === "up" || profileForm.rounding_mode === "down"
        ? profileForm.rounding_mode
        : "none";
    if (roundingMode !== "none" && roundingIncrement <= 0) {
      setProfileError("Rounding increment must be greater than 0 when rounding mode is enabled.");
      return null;
    }

    return {
      ...active.settings,
      material_markup_pct: materialMarkup,
      labor_markup_pct: laborMarkup,
      overhead_pct: overhead,
      profit_pct: profit,
      commission_amount: commission,
      tools_rental_amount: toolsRental,
      tools_rental_type: profileForm.tools_rental_type === "%" ? "%" : "$",
      shipping_amount: shipping,
      use_tax_pct: useTax,
      minimum_bid_amount: minimumBid,
      rounding_increment: roundingIncrement,
      rounding_mode: roundingMode,
    };
  };

  const saveActiveProfile = () => {
    const updatedSettings = parseProfileFormSettings();
    if (!updatedSettings) {
      return;
    }

    const now = new Date().toISOString();
    const active = getActiveBiddingProfile(profileLibrary);
    const next = normalizeBiddingProfileLibrary({
      ...profileLibrary,
      profiles: profileLibrary.profiles.map((profile) =>
        profile.profile_id === active.profile_id
          ? { ...profile, settings: updatedSettings, updated_at: now }
          : profile,
      ),
    });
    setProfileLibrary(next);
    writeBiddingProfileLibrary(userId, next);
    setProfileError(null);
    setProfileMessage("Active profile saved.");
  };

  const createProfileFromCurrent = () => {
    const newSettings = parseProfileFormSettings();
    if (!newSettings) {
      return;
    }
    const nextName = normalizeProfileName(profileNameInput);
    const duplicateName = profileLibrary.profiles.some(
      (profile) => profile.name.trim().toLowerCase() === nextName.toLowerCase(),
    );
    if (duplicateName) {
      setProfileError(`A profile named "${nextName}" already exists.`);
      return;
    }

    const created = buildNamedProfile(nextName, newSettings);
    const next = normalizeBiddingProfileLibrary({
      active_profile_id: created.profile_id,
      profiles: [...profileLibrary.profiles, created],
    });
    setProfileLibrary(next);
    writeBiddingProfileLibrary(userId, next);
    setProfileForm(biddingProfileToFormValues(created.settings));
    setProfileNameInput(created.name);
    setProfileError(null);
    setProfileMessage(`Created profile ${created.name}.`);
  };

  const renameActiveProfile = () => {
    const active = getActiveBiddingProfile(profileLibrary);
    const nextName = normalizeProfileName(profileNameInput);
    const duplicateName = profileLibrary.profiles.some(
      (profile) =>
        profile.profile_id !== active.profile_id &&
        profile.name.trim().toLowerCase() === nextName.toLowerCase(),
    );
    if (duplicateName) {
      setProfileError(`A profile named "${nextName}" already exists.`);
      return;
    }

    const now = new Date().toISOString();
    const next = normalizeBiddingProfileLibrary({
      ...profileLibrary,
      profiles: profileLibrary.profiles.map((profile) =>
        profile.profile_id === active.profile_id ? { ...profile, name: nextName, updated_at: now } : profile,
      ),
    });
    setProfileLibrary(next);
    writeBiddingProfileLibrary(userId, next);
    setProfileNameInput(nextName);
    setProfileError(null);
    setProfileMessage(`Renamed active profile to ${nextName}.`);
  };

  const deleteActiveProfile = () => {
    if (profileLibrary.profiles.length <= 1) {
      setProfileError("At least one bidding profile is required.");
      return;
    }
    const active = getActiveBiddingProfile(profileLibrary);
    if (!window.confirm(`Delete profile "${active.name}"?`)) {
      return;
    }

    const remaining = profileLibrary.profiles.filter((profile) => profile.profile_id !== active.profile_id);
    const next = normalizeBiddingProfileLibrary({
      active_profile_id: remaining[0].profile_id,
      profiles: remaining,
    });
    const nextActive = getActiveBiddingProfile(next);
    setProfileLibrary(next);
    writeBiddingProfileLibrary(userId, next);
    setProfileForm(biddingProfileToFormValues(nextActive.settings));
    setProfileNameInput(nextActive.name);
    setProfileError(null);
    setProfileMessage(`Deleted profile ${active.name}. Active profile is now ${nextActive.name}.`);
  };

  const setAlertFieldValue = (key: WorkflowAlertSettingsField, value: string) => {
    setAlertForm((prev) => ({
      ...prev,
      [key]: value,
    }));
    setAlertsError(null);
    setAlertsMessage(null);
  };

  const unlockSettingsAccess = async (event: FormEvent) => {
    event.preventDefault();
    if (!settingsPassword.trim()) {
      setSettingsError("Enter your password to access Settings.");
      return;
    }

    try {
      setSettingsBusy(true);
      setSettingsError(null);
      const verifyResult = await verifyPassword({ password: settingsPassword });
      if (!verifyResult.valid) {
        setSettingsError("Password confirmation failed for this account.");
        return;
      }
      setIsSettingsUnlocked(true);
      setSettingsPassword("");
      setAlertForm(alertSettingsToFormValues(alertSettings));
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : "Password confirmation failed.");
    } finally {
      setSettingsBusy(false);
    }
  };

  const saveAlertSettings = (event: FormEvent) => {
    event.preventDefault();
    const nextSettings = { ...alertSettings };
    for (const field of workflowAlertSettingFields) {
      const rawValue = (alertForm[field.key] ?? "").trim();
      if (!rawValue) {
        setAlertsError(`${field.label} is required.`);
        return;
      }
      const parsed = Number(rawValue);
      if (!Number.isFinite(parsed) || !Number.isInteger(parsed)) {
        setAlertsError(`${field.label} must be a whole number.`);
        return;
      }
      if (parsed < field.min || parsed > field.max) {
        setAlertsError(`${field.label} must be between ${field.min} and ${field.max} days.`);
        return;
      }
      nextSettings[field.key] = parsed;
    }
    setAlertSettings(nextSettings);
    writeWorkflowAlertSettings(userId, nextSettings);
    setAlertsError(null);
    setAlertsMessage("Alerts settings saved.");
  };

  const updateWorkerPresetLibrary = (nextLibrary: WorkerPresetLibrary) => {
    const normalized = normalizeWorkerPresetLibrary(nextLibrary);
    setWorkerPresetLibrary(normalized);
    writeWorkerPresetLibrary(userId, normalized);
    return normalized;
  };

  const loadWorkerPresetIntoForm = (presetId: string, showMessage = true) => {
    setSelectedWorkerPresetId(presetId);
    const preset = workerPresetLibrary.presets.find((candidate) => candidate.preset_id === presetId);
    if (!preset) {
      setWorkerPresetNameInput("");
      setWorkerPresetWorkers([{ ...EMPTY_WORKER_INPUT }]);
      return;
    }
    setWorkerPresetNameInput(preset.name);
    setWorkerPresetWorkers(workerPresetWorkersToInputRows(preset.workers));
    setWorkerPresetError(null);
    setWorkerPresetMessage(showMessage ? `Loaded preset ${preset.name}.` : null);
  };

  const openCreateWorkerPresetEditor = () => {
    setWorkerPresetEditorMode("create");
    setSelectedWorkerPresetId("");
    setWorkerPresetNameInput("");
    setWorkerPresetWorkers([{ ...EMPTY_WORKER_INPUT }]);
    setWorkerPresetError(null);
    setWorkerPresetMessage(null);
  };

  const openEditWorkerPresetEditor = () => {
    if (workerPresetLibrary.presets.length === 0) {
      setWorkerPresetEditorMode("create");
      setSelectedWorkerPresetId("");
      setWorkerPresetNameInput("");
      setWorkerPresetWorkers([{ ...EMPTY_WORKER_INPUT }]);
      setWorkerPresetError("No crew presets found. Create a preset first.");
      setWorkerPresetMessage(null);
      return;
    }
    const targetPresetId =
      selectedWorkerPresetId &&
      workerPresetLibrary.presets.some((preset) => preset.preset_id === selectedWorkerPresetId)
        ? selectedWorkerPresetId
        : workerPresetLibrary.presets[0].preset_id;
    setWorkerPresetEditorMode("edit");
    loadWorkerPresetIntoForm(targetPresetId, false);
  };

  const closeWorkerPresetEditor = () => {
    setWorkerPresetEditorMode("closed");
    setWorkerPresetError(null);
    setWorkerPresetMessage(null);
  };

  const parseWorkerPresetWorkers = (): WorkerPresetWorker[] | null => {
    const parsed = workerInputRowsToPresetWorkers(workerPresetWorkers);
    if (parsed.length === 0) {
      setWorkerPresetError("Add at least one worker with a name.");
      return null;
    }
    return parsed;
  };

  const saveWorkerPreset = () => {
    if (workerPresetEditorMode === "closed") {
      setWorkerPresetError("Choose Create Preset or Edit Preset first.");
      return;
    }
    const isEditing = workerPresetEditorMode === "edit";
    if (isEditing && !selectedWorkerPresetId) {
      setWorkerPresetError("Select a preset to edit.");
      return;
    }
    const workers = parseWorkerPresetWorkers();
    if (!workers) {
      return;
    }
    const nextName = normalizeWorkerPresetName(workerPresetNameInput);
    const nameTaken = workerPresetLibrary.presets.some(
      (preset) =>
        preset.preset_id !== (isEditing ? selectedWorkerPresetId : "") &&
        preset.name.trim().toLowerCase() === nextName.toLowerCase(),
    );
    if (nameTaken) {
      setWorkerPresetError(`A worker preset named "${nextName}" already exists.`);
      return;
    }
    if (!isEditing) {
      const created = {
        preset_id: createWorkerPresetId(),
        name: nextName,
        workers,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } satisfies WorkerPreset;
      updateWorkerPresetLibrary({ presets: [...workerPresetLibrary.presets, created] });
      setSelectedWorkerPresetId(created.preset_id);
      setWorkerPresetEditorMode("edit");
      setWorkerPresetError(null);
      setWorkerPresetMessage(`Created preset ${created.name}.`);
      return;
    }
    const now = new Date().toISOString();
    updateWorkerPresetLibrary({
      presets: workerPresetLibrary.presets.map((preset) =>
        preset.preset_id === selectedWorkerPresetId
          ? { ...preset, name: nextName, workers, updated_at: now }
          : preset,
      ),
    });
    setWorkerPresetMessage(`Saved preset ${nextName}.`);
    setWorkerPresetError(null);
  };

  const newWorkerPreset = () => {
    openCreateWorkerPresetEditor();
  };

  const deleteWorkerPreset = () => {
    if (!selectedWorkerPresetId) {
      setWorkerPresetError("Select a preset to delete.");
      return;
    }
    const current = workerPresetLibrary.presets.find((preset) => preset.preset_id === selectedWorkerPresetId);
    if (!current) {
      setWorkerPresetError("Select a valid preset to delete.");
      return;
    }
    if (!window.confirm(`Delete worker preset "${current.name}"?`)) {
      return;
    }
    const remaining = workerPresetLibrary.presets.filter((preset) => preset.preset_id !== selectedWorkerPresetId);
    updateWorkerPresetLibrary({ presets: remaining });
    if (remaining.length > 0) {
      setWorkerPresetEditorMode("edit");
      loadWorkerPresetIntoForm(remaining[0].preset_id, false);
    } else {
      setWorkerPresetEditorMode("create");
      setSelectedWorkerPresetId("");
      setWorkerPresetNameInput("");
      setWorkerPresetWorkers([{ ...EMPTY_WORKER_INPUT }]);
    }
    setWorkerPresetMessage(`Deleted preset ${current.name}.`);
    setWorkerPresetError(null);
  };

  const updateSavedWorkerLibrary = (nextLibrary: SavedWorkerLibrary) => {
    const normalized = normalizeSavedWorkerLibrary(nextLibrary);
    setSavedWorkerLibrary(normalized);
    writeSavedWorkerLibrary(userId, normalized);
    return normalized;
  };

  const loadSavedWorkerToForm = (workerId: string, showMessage = true) => {
    setSelectedSavedWorkerId(workerId);
    const worker = savedWorkerLibrary.workers.find((candidate) => candidate.worker_id === workerId);
    if (!worker) {
      setSavedWorkerForm({ ...EMPTY_WORKER_INPUT });
      return;
    }
    setSavedWorkerForm({
      name: worker.name,
      wage_per_hour: String(worker.wage_per_hour),
      hours: String(worker.hours),
    });
    setSavedWorkerError(null);
    setSavedWorkerMessage(showMessage ? `Loaded saved worker ${worker.name}.` : null);
  };

  const openCreateSavedWorkerEditor = () => {
    setSavedWorkerEditorMode("create");
    setSelectedSavedWorkerId("");
    setSavedWorkerForm({ ...EMPTY_WORKER_INPUT });
    setSavedWorkerError(null);
    setSavedWorkerMessage(null);
  };

  const openEditSavedWorkerEditor = () => {
    if (savedWorkerLibrary.workers.length === 0) {
      setSavedWorkerEditorMode("create");
      setSelectedSavedWorkerId("");
      setSavedWorkerForm({ ...EMPTY_WORKER_INPUT });
      setSavedWorkerError("No saved workers found. Create a worker first.");
      setSavedWorkerMessage(null);
      return;
    }
    const targetWorkerId =
      selectedSavedWorkerId &&
      savedWorkerLibrary.workers.some((worker) => worker.worker_id === selectedSavedWorkerId)
        ? selectedSavedWorkerId
        : savedWorkerLibrary.workers[0].worker_id;
    setSavedWorkerEditorMode("edit");
    loadSavedWorkerToForm(targetWorkerId, false);
  };

  const closeSavedWorkerEditor = () => {
    setSavedWorkerEditorMode("closed");
    setSavedWorkerError(null);
    setSavedWorkerMessage(null);
  };

  const parseSavedWorkerForm = (): { name: string; wage_per_hour: number; hours: number } | null => {
    const name = savedWorkerForm.name.trim();
    if (!name) {
      setSavedWorkerError("Worker name is required.");
      return null;
    }
    const wage = toNumber(savedWorkerForm.wage_per_hour);
    if (wage === undefined || wage < 0) {
      setSavedWorkerError("Wage/hour must be a valid non-negative number.");
      return null;
    }
    const hours = toNumber(savedWorkerForm.hours);
    if (hours === undefined || hours < 0) {
      setSavedWorkerError("Hours must be a valid non-negative number.");
      return null;
    }
    return { name, wage_per_hour: wage, hours };
  };

  const saveSavedWorker = () => {
    if (savedWorkerEditorMode === "closed") {
      setSavedWorkerError("Choose Create Worker or Edit Worker first.");
      return;
    }
    const isEditing = savedWorkerEditorMode === "edit";
    if (isEditing && !selectedSavedWorkerId) {
      setSavedWorkerError("Select a saved worker to edit.");
      return;
    }
    const parsed = parseSavedWorkerForm();
    if (!parsed) {
      return;
    }
    const duplicateName = savedWorkerLibrary.workers.some(
      (worker) =>
        worker.worker_id !== (isEditing ? selectedSavedWorkerId : "") &&
        worker.name.trim().toLowerCase() === parsed.name.toLowerCase(),
    );
    if (duplicateName) {
      setSavedWorkerError(`A saved worker named "${parsed.name}" already exists.`);
      return;
    }

    if (!isEditing) {
      const created: SavedWorker = {
        worker_id: createSavedWorkerId(),
        name: parsed.name,
        wage_per_hour: parsed.wage_per_hour,
        hours: parsed.hours,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      updateSavedWorkerLibrary({ workers: [...savedWorkerLibrary.workers, created] });
      setSelectedSavedWorkerId(created.worker_id);
      setSavedWorkerEditorMode("edit");
      setSavedWorkerError(null);
      setSavedWorkerMessage(`Saved worker ${created.name}.`);
      return;
    }

    const now = new Date().toISOString();
    updateSavedWorkerLibrary({
      workers: savedWorkerLibrary.workers.map((worker) =>
        worker.worker_id === selectedSavedWorkerId
          ? {
              ...worker,
              name: parsed.name,
              wage_per_hour: parsed.wage_per_hour,
              hours: parsed.hours,
              updated_at: now,
            }
          : worker,
      ),
    });
    setSavedWorkerError(null);
    setSavedWorkerMessage(`Saved worker ${parsed.name}.`);
  };

  const newSavedWorker = () => {
    openCreateSavedWorkerEditor();
  };

  const deleteSavedWorker = () => {
    if (!selectedSavedWorkerId) {
      setSavedWorkerError("Select a saved worker to delete.");
      return;
    }
    const current = savedWorkerLibrary.workers.find((worker) => worker.worker_id === selectedSavedWorkerId);
    if (!current) {
      setSavedWorkerError("Select a valid saved worker to delete.");
      return;
    }
    if (!window.confirm(`Delete saved worker "${current.name}"?`)) {
      return;
    }
    const remaining = savedWorkerLibrary.workers.filter((worker) => worker.worker_id !== selectedSavedWorkerId);
    updateSavedWorkerLibrary({ workers: remaining });
    if (remaining.length > 0) {
      const nextWorker = remaining[0];
      setSavedWorkerEditorMode("edit");
      setSelectedSavedWorkerId(nextWorker.worker_id);
      setSavedWorkerForm({
        name: nextWorker.name,
        wage_per_hour: String(nextWorker.wage_per_hour),
        hours: String(nextWorker.hours),
      });
    } else {
      setSavedWorkerEditorMode("create");
      setSelectedSavedWorkerId("");
      setSavedWorkerForm({ ...EMPTY_WORKER_INPUT });
    }
    setSavedWorkerError(null);
    setSavedWorkerMessage(`Deleted saved worker ${current.name}.`);
  };

  const updatePresetWorker = (index: number, patch: Partial<WorkerInput>) => {
    setWorkerPresetWorkers((prev) =>
      prev.map((worker, i) => (i === index ? { ...worker, ...patch } : worker)),
    );
    setWorkerPresetError(null);
    setWorkerPresetMessage(null);
  };

  const removePresetWorker = (index: number) => {
    setWorkerPresetWorkers((prev) => {
      if (prev.length <= 1) {
        return prev;
      }
      return prev.filter((_, i) => i !== index);
    });
    setWorkerPresetError(null);
    setWorkerPresetMessage(null);
  };

  const saveDefaultPricingPath = () => {
    const normalized = defaultPricingPath.trim();
    if (!normalized) {
      setDefaultPricingError("Enter a valid Excel file path or choose a file.");
      setDefaultPricingMessage(null);
      return;
    }
    writeDefaultPricingFilePath(userId, normalized);
    setDefaultPricingPath(normalized);
    setDefaultPricingError(null);
    setDefaultPricingMessage("Default pricing file saved.");
  };

  const chooseDefaultPricingFile = async () => {
    setDefaultPricingError(null);
    setDefaultPricingMessage(null);

    const selectedPath = await pickExcelFilePathFromDesktop();
    if (selectedPath) {
      writeDefaultPricingFilePath(userId, selectedPath);
      setDefaultPricingPath(selectedPath);
      setDefaultPricingMessage("Default pricing file saved.");
      return;
    }

    defaultPricingPickerRef.current?.click();
  };

  const clearDefaultPricingPath = () => {
    writeDefaultPricingFilePath(userId, "");
    setDefaultPricingPath("");
    setDefaultPricingError(null);
    setDefaultPricingMessage("Default pricing file cleared.");
  };

  const handleDefaultPricingFileSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const nativePath = getNativeFilePath(file);
    if (!nativePath) {
      setDefaultPricingError(
        "Unable to read local file path from this selection. Paste the path manually or use desktop file picker.",
      );
      setDefaultPricingMessage(null);
      event.target.value = "";
      return;
    }
    writeDefaultPricingFilePath(userId, nativePath);
    setDefaultPricingPath(nativePath);
    setDefaultPricingError(null);
    setDefaultPricingMessage("Default pricing file saved.");
    event.target.value = "";
  };

  return (
    <section className="panel-stack settings-shell">
      <article className="panel">
        <h2>Settings</h2>
        <p>Manage bidding profiles, workflow alerts, and worker presets for the team.</p>
        <p className="settings-username"><strong>User:</strong> {username}</p>
      </article>
      {!isSettingsUnlocked ? (
        <article className="panel settings-section">
          <h3>Enter Settings Password</h3>
          <p className="alerts-modal-intro">
            Confirm your account password to open settings.
          </p>
          {settingsError ? <p className="alerts-modal-error">{settingsError}</p> : null}
          <form className="alerts-lock-form" onSubmit={unlockSettingsAccess}>
            <label>
              Account Password
              <input
                type="password"
                value={settingsPassword}
                onChange={(e) => setSettingsPassword(e.target.value)}
                autoComplete="current-password"
                required
                disabled={settingsBusy}
              />
            </label>
            <button className="nav-item" type="submit" disabled={settingsBusy}>
              {settingsBusy ? "Checking..." : "Open Settings"}
            </button>
          </form>
        </article>
      ) : (
        <>
      {LEGACY_SERVER_PATHS_ENABLED && <article className="panel settings-section">
        <div className="settings-section-header">
          <h3>Default Pricing Excel File</h3>
          <div className="bidding-profile-actions">
            <button
              className="nav-item compact"
              type="button"
              onClick={() => void chooseDefaultPricingFile()}
            >
              Choose Excel
            </button>
            <button className="nav-item compact" type="button" onClick={saveDefaultPricingPath}>
              Save As Default
            </button>
            <button className="nav-item compact" type="button" onClick={clearDefaultPricingPath}>
              Clear
            </button>
          </div>
        </div>
        <p className="bidding-profile-note">
          This file will auto-fill on the Bidding page so you do not need to choose it each time.
        </p>
        {defaultPricingMessage ? <p className="bidding-profile-feedback">{defaultPricingMessage}</p> : null}
        {defaultPricingError ? <p className="alerts-modal-error">{defaultPricingError}</p> : null}
        <label>
          Excel File Path
          <input
            value={defaultPricingPath}
            onChange={(e) => {
              setDefaultPricingPath(e.target.value);
              setDefaultPricingError(null);
              setDefaultPricingMessage(null);
            }}
            placeholder="C:\\Projects\\Pricing\\ERICO_Price_List.xlsx"
          />
        </label>
        <input
          ref={defaultPricingPickerRef}
          type="file"
          accept=".xlsx,.xls,.xlsm,.csv"
          onChange={handleDefaultPricingFileSelected}
          style={{ display: "none" }}
        />
      </article>}
      <article className="panel settings-section">
        <div className="settings-section-header">
          <h3>Bidding Profile</h3>
          <div className="bidding-profile-actions">
            <button className="nav-item compact" type="button" onClick={saveActiveProfile}>
              Save Active
            </button>
            <button className="nav-item compact" type="button" onClick={createProfileFromCurrent}>
              Save As New
            </button>
            <button className="nav-item compact" type="button" onClick={renameActiveProfile}>
              Rename Active
            </button>
            <button className="nav-item compact" type="button" onClick={deleteActiveProfile}>
              Delete Active
            </button>
          </div>
        </div>
        <p className="bidding-profile-note">Pricing profile used during bid preview and export.</p>
        {profileMessage ? <p className="bidding-profile-feedback">{profileMessage}</p> : null}
        {profileError ? <p className="alerts-modal-error">{profileError}</p> : null}
        <div className="bidding-profile-meta">
          <label>
            Active Profile
            <select
              value={profileLibrary.active_profile_id}
              onChange={(e) => switchActiveProfile(e.target.value)}
            >
              {profileLibrary.profiles.map((profile) => (
                <option key={profile.profile_id} value={profile.profile_id}>
                  {profile.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Profile Name
            <input
              value={profileNameInput}
              onChange={(e) => {
                setProfileNameInput(e.target.value);
                setProfileError(null);
                setProfileMessage(null);
              }}
              placeholder="Commercial"
            />
          </label>
        </div>
        <div className="bidding-profile-grid">
          <label>
            Material Markup (%)
            <input value={profileForm.material_markup_pct} onChange={(e) => setProfileField("material_markup_pct", e.target.value)} />
            <small>Use 0 when the imported column is already a customer/list price.</small>
          </label>
          <label>
            Labor Markup (%)
            <input value={profileForm.labor_markup_pct} onChange={(e) => setProfileField("labor_markup_pct", e.target.value)} />
          </label>
          <label>
            Overhead (%)
            <input value={profileForm.overhead_pct} onChange={(e) => setProfileField("overhead_pct", e.target.value)} />
          </label>
          <label>
            Profit (%)
            <input value={profileForm.profit_pct} onChange={(e) => setProfileField("profit_pct", e.target.value)} />
          </label>
          <label>
            Use Tax (%)
            <input value={profileForm.use_tax_pct} onChange={(e) => setProfileField("use_tax_pct", e.target.value)} />
          </label>
          <label>
            Shipping ($)
            <input value={profileForm.shipping_amount} onChange={(e) => setProfileField("shipping_amount", e.target.value)} />
          </label>
          <label>
            Commission ($)
            <input value={profileForm.commission_amount} onChange={(e) => setProfileField("commission_amount", e.target.value)} />
          </label>
          <label>
            Tools/Rental Type
            <select value={profileForm.tools_rental_type} onChange={(e) => setProfileField("tools_rental_type", e.target.value)}>
              <option value="$">Flat Dollar ($)</option>
              <option value="%">Percent of Subtotal (%)</option>
            </select>
          </label>
          <label>
            Tools/Rental Value
            <input value={profileForm.tools_rental_amount} onChange={(e) => setProfileField("tools_rental_amount", e.target.value)} />
          </label>
          <label>
            Minimum Bid Floor ($)
            <input value={profileForm.minimum_bid_amount} onChange={(e) => setProfileField("minimum_bid_amount", e.target.value)} />
          </label>
          <label>
            Rounding Mode
            <select value={profileForm.rounding_mode} onChange={(e) => setProfileField("rounding_mode", e.target.value)}>
              <option value="none">None</option>
              <option value="nearest">Nearest Increment</option>
              <option value="up">Always Up</option>
              <option value="down">Always Down</option>
            </select>
          </label>
          <label>
            Rounding Increment ($)
            <input value={profileForm.rounding_increment} onChange={(e) => setProfileField("rounding_increment", e.target.value)} />
          </label>
        </div>
      </article>

      <article className="panel settings-section">
        <div className="settings-section-header">
          <h3>Alerts</h3>
        </div>
        <p className="alerts-modal-intro">Moved from Jobs Board to central settings.</p>
        {alertsError ? <p className="alerts-modal-error">{alertsError}</p> : null}
        {alertsMessage ? <p className="bidding-profile-feedback">{alertsMessage}</p> : null}
        <form className="alerts-settings-form" onSubmit={saveAlertSettings}>
          {workflowAlertSettingFields.map((field) => (
            <label key={field.key}>
              {field.label}
              <input
                type="number"
                min={field.min}
                max={field.max}
                step={1}
                value={alertForm[field.key]}
                onChange={(e) => setAlertFieldValue(field.key, e.target.value)}
              />
              <small>{field.description}</small>
            </label>
          ))}
          <div className="alerts-modal-actions">
            <button className="nav-item compact" type="button" onClick={() => setAlertForm(alertSettingsToFormValues(alertSettings))}>
              Reset
            </button>
            <button className="nav-item" type="submit">Save Alerts</button>
          </div>
        </form>
      </article>

      <article className="panel settings-section">
        <div className="settings-section-header">
          <h3>Worker Presets</h3>
          <div className="bidding-profile-actions">
            <button
              className={`nav-item compact${workerPresetEditorMode === "create" ? " active" : ""}`}
              type="button"
              onClick={newWorkerPreset}
            >
              Create Preset
            </button>
            <button
              className={`nav-item compact${workerPresetEditorMode === "edit" ? " active" : ""}`}
              type="button"
              onClick={openEditWorkerPresetEditor}
            >
              Edit Preset
            </button>
          </div>
        </div>
        <p className="bidding-profile-note">Managers can create crew templates for bidding.</p>
        {workerPresetError ? <p className="alerts-modal-error">{workerPresetError}</p> : null}
        {workerPresetMessage ? <p className="bidding-profile-feedback">{workerPresetMessage}</p> : null}
        {workerPresetEditorMode !== "closed" ? (
          <div className="settings-editor-shell">
            <div className="bidding-profile-meta">
              {workerPresetEditorMode === "edit" ? (
                <label>
                  Preset
                  <select
                    value={selectedWorkerPresetId}
                    onChange={(e) => loadWorkerPresetIntoForm(e.target.value, false)}
                  >
                    <option value="">Select preset</option>
                    {workerPresetLibrary.presets.map((preset) => (
                      <option key={preset.preset_id} value={preset.preset_id}>
                        {preset.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                Preset Name
                <input
                  value={workerPresetNameInput}
                  onChange={(e) => {
                    setWorkerPresetNameInput(e.target.value);
                    setWorkerPresetError(null);
                    setWorkerPresetMessage(null);
                  }}
                  placeholder="Service Crew A"
                />
              </label>
            </div>
            <div className="worker-grid">
              {workerPresetWorkers.map((worker, index) => (
                <div key={index} className="worker-row worker-row-with-remove">
                  <input
                    placeholder="Name"
                    value={worker.name}
                    onChange={(e) => updatePresetWorker(index, { name: e.target.value })}
                  />
                  <input
                    placeholder="Wage/hour"
                    value={worker.wage_per_hour}
                    onChange={(e) => updatePresetWorker(index, { wage_per_hour: e.target.value })}
                  />
                  <input
                    placeholder="Hours"
                    value={worker.hours}
                    onChange={(e) => updatePresetWorker(index, { hours: e.target.value })}
                  />
                  <button
                    className="nav-item compact"
                    type="button"
                    onClick={() => removePresetWorker(index)}
                    disabled={workerPresetWorkers.length <= 1}
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <div className="settings-editor-actions">
              <button
                className="nav-item compact"
                type="button"
                onClick={() => setWorkerPresetWorkers((prev) => [...prev, { ...EMPTY_WORKER_INPUT }])}
              >
                Add Worker
              </button>
              <button className="nav-item compact" type="button" onClick={saveWorkerPreset}>
                {workerPresetEditorMode === "create" ? "Create Preset" : "Save Preset"}
              </button>
              {workerPresetEditorMode === "edit" ? (
                <button className="nav-item compact" type="button" onClick={deleteWorkerPreset}>
                  Delete Preset
                </button>
              ) : null}
              <button className="nav-item compact" type="button" onClick={closeWorkerPresetEditor}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <p className="settings-editor-empty">Click Create Preset or Edit Preset to open this editor.</p>
        )}
      </article>

      <article className="panel settings-section">
        <div className="settings-section-header">
          <h3>Saved Workers</h3>
          <div className="bidding-profile-actions">
            <button
              className={`nav-item compact${savedWorkerEditorMode === "create" ? " active" : ""}`}
              type="button"
              onClick={newSavedWorker}
            >
              Create Worker
            </button>
            <button
              className={`nav-item compact${savedWorkerEditorMode === "edit" ? " active" : ""}`}
              type="button"
              onClick={openEditSavedWorkerEditor}
            >
              Edit Worker
            </button>
          </div>
        </div>
        <p className="bidding-profile-note">
          Save individual workers so you can add them to bids with or without a crew preset.
        </p>
        {savedWorkerError ? <p className="alerts-modal-error">{savedWorkerError}</p> : null}
        {savedWorkerMessage ? <p className="bidding-profile-feedback">{savedWorkerMessage}</p> : null}
        {savedWorkerEditorMode !== "closed" ? (
          <div className="settings-editor-shell">
            <div className="bidding-profile-meta">
              {savedWorkerEditorMode === "edit" ? (
                <label>
                  Saved Worker
                  <select
                    value={selectedSavedWorkerId}
                    onChange={(e) => loadSavedWorkerToForm(e.target.value, false)}
                  >
                    <option value="">Select saved worker</option>
                    {savedWorkerLibrary.workers.map((worker) => (
                      <option key={worker.worker_id} value={worker.worker_id}>
                        {worker.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <label>
                Name
                <input
                  value={savedWorkerForm.name}
                  onChange={(e) => {
                    setSavedWorkerForm((prev) => ({ ...prev, name: e.target.value }));
                    setSavedWorkerError(null);
                    setSavedWorkerMessage(null);
                  }}
                  placeholder="Lead Tech"
                />
              </label>
              <label>
                Wage/Hour
                <input
                  value={savedWorkerForm.wage_per_hour}
                  onChange={(e) => {
                    setSavedWorkerForm((prev) => ({ ...prev, wage_per_hour: e.target.value }));
                    setSavedWorkerError(null);
                    setSavedWorkerMessage(null);
                  }}
                  placeholder="45"
                />
              </label>
              <label>
                Hours
                <input
                  value={savedWorkerForm.hours}
                  onChange={(e) => {
                    setSavedWorkerForm((prev) => ({ ...prev, hours: e.target.value }));
                    setSavedWorkerError(null);
                    setSavedWorkerMessage(null);
                  }}
                  placeholder="8"
                />
              </label>
            </div>
            <div className="settings-editor-actions">
              <button className="nav-item compact" type="button" onClick={saveSavedWorker}>
                {savedWorkerEditorMode === "create" ? "Create Worker" : "Save Worker"}
              </button>
              {savedWorkerEditorMode === "edit" ? (
                <button className="nav-item compact" type="button" onClick={deleteSavedWorker}>
                  Delete Worker
                </button>
              ) : null}
              <button className="nav-item compact" type="button" onClick={closeSavedWorkerEditor}>
                Close
              </button>
            </div>
          </div>
        ) : (
          <p className="settings-editor-empty">Click Create Worker or Edit Worker to open this editor.</p>
        )}
      </article>
        </>
      )}
    </section>
  );
}

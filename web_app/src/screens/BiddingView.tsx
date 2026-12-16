import { ChangeEvent, FormEvent, useEffect, useRef, useState } from "react";
import { clearBidAutosave, confirmBid, confirmBidUpload, exportBidExcel, exportBidExcelUpload, exportBidPdf, exportBidPdfUpload, getBidAutosave, previewBid, previewBidUpload, saveBidAutosave } from "../api/client";
import { BidPreviewResponse } from "../api/types";
import { money, toNumber } from "../shared/format";
import { sanitizeFileName, saveBlobWithDialog, isAbortError, getNativeFilePath } from "../shared/files";
import { LEGACY_SERVER_PATHS_ENABLED, WorkerInput, PricingPolicy, BiddingWorkspaceDraft, WorkerPresetLibrary, SavedWorkerLibrary, BiddingProfileSettings, NamedBiddingProfile, BiddingProfileLibrary, EMPTY_WORKER_INPUT, readDefaultPricingFilePath, normalizeBiddingProfileLibrary, getActiveBiddingProfile, readBiddingProfileLibrary, writeBiddingProfileLibrary, workerPresetWorkersToInputRows, readWorkerPresetLibrary, readSavedWorkerLibrary } from "../shared/preferences";

export function BiddingView({
  userId,
  onOpenJobs,
  restoreDraftOnMount,
}: {
  userId: number;
  onOpenJobs: () => void;
  restoreDraftOnMount: boolean;
}) {
  const [pricingPath, setPricingPath] = useState(() => readDefaultPricingFilePath(userId));
  const [pricingSheet, setPricingSheet] = useState("");
  const [pricingPolicy, setPricingPolicy] = useState<PricingPolicy>("auto");
  const [pricingFile, setPricingFile] = useState<File | null>(null);
  const [projectName, setProjectName] = useState("");
  const [buildingHeight, setBuildingHeight] = useState("");
  const [roofArea, setRoofArea] = useState("");
  const [perimeter, setPerimeter] = useState("");
  const [hasManualPerimeterOverride, setHasManualPerimeterOverride] = useState(false);
  const [roofLength, setRoofLength] = useState("");
  const [roofWidth, setRoofWidth] = useState("");
  const [numCorners, setNumCorners] = useState("4");
  const [showAdvancedDimensions, setShowAdvancedDimensions] = useState(false);
  const [preferredMaterial, setPreferredMaterial] = useState("copper");
  const [workers, setWorkers] = useState<WorkerInput[]>([{ ...EMPTY_WORKER_INPUT }]);
  const [preview, setPreview] = useState<BidPreviewResponse | null>(null);
  const [materialSkus, setMaterialSkus] = useState<Record<string, string>>({});
  const reviewedInput = useRef<{ file: File | null; inputs: string; key: string; digest: string } | null>(null);
  const [isRestoringDraft, setIsRestoringDraft] = useState(false);
  const [draftReady, setDraftReady] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [draftStatusMessage, setDraftStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isConfirmingBid, setIsConfirmingBid] = useState(false);
  const [isExportingExcel, setIsExportingExcel] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [exportNotice, setExportNotice] = useState<{
    kind: "success" | "error";
    message: string;
  } | null>(null);
  const [profileLibrary, setProfileLibrary] = useState<BiddingProfileLibrary>(() =>
    readBiddingProfileLibrary(userId),
  );
  const [selectedProfileId, setSelectedProfileId] = useState<string>(() =>
    readBiddingProfileLibrary(userId).active_profile_id,
  );
  const [workerPresetLibrary, setWorkerPresetLibrary] = useState<WorkerPresetLibrary>(() =>
    readWorkerPresetLibrary(userId),
  );
  const [selectedWorkerPresetId, setSelectedWorkerPresetId] = useState<string>("");
  const [appliedWorkerPresetId, setAppliedWorkerPresetId] = useState<string>("");
  const [savedWorkerLibrary, setSavedWorkerLibrary] = useState<SavedWorkerLibrary>(() =>
    readSavedWorkerLibrary(userId),
  );
  const [selectedSavedWorkerId, setSelectedSavedWorkerId] = useState<string>("");
  const [appliedSavedWorkerId, setAppliedSavedWorkerId] = useState<string>("");
  const [workerActionNotice, setWorkerActionNotice] = useState<string | null>(null);
  const pricingPickerRef = useRef<HTMLInputElement | null>(null);
  const draftSaveTimerRef = useRef<number | null>(null);
  const exportNoticeTimerRef = useRef<number | null>(null);

  const clearExportNoticeTimer = () => {
    if (exportNoticeTimerRef.current !== null) {
      window.clearTimeout(exportNoticeTimerRef.current);
      exportNoticeTimerRef.current = null;
    }
  };

  const showExportNotice = (kind: "success" | "error", message: string) => {
    clearExportNoticeTimer();
    setExportNotice({ kind, message });
    exportNoticeTimerRef.current = window.setTimeout(() => {
      setExportNotice(null);
      exportNoticeTimerRef.current = null;
    }, 5000);
  };

  useEffect(
    () => () => {
      clearExportNoticeTimer();
      if (draftSaveTimerRef.current !== null) {
        window.clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    },
    [],
  );
  useEffect(() => {
    let canceled = false;
    const library = readBiddingProfileLibrary(userId);
    setProfileLibrary(library);
    setSelectedProfileId(library.active_profile_id);
    setWorkerPresetLibrary(readWorkerPresetLibrary(userId));
    setSavedWorkerLibrary(readSavedWorkerLibrary(userId));
    setPricingPath(readDefaultPricingFilePath(userId));
    setPricingFile(null);
    setSelectedWorkerPresetId("");
    setAppliedWorkerPresetId("");
    setSelectedSavedWorkerId("");
    setAppliedSavedWorkerId("");
    setWorkerActionNotice(null);
    setWorkers([{ ...EMPTY_WORKER_INPUT }]);
    setPerimeter("");
    setHasManualPerimeterOverride(false);
    setRoofLength("");
    setRoofWidth("");
    setDraftSavedAt(null);
    setDraftStatusMessage(null);
    setDraftReady(false);
    setIsRestoringDraft(true);

    const restoreDraft = async () => {
      if (!restoreDraftOnMount) {
        setDraftStatusMessage("Starting a new bid.");
        setIsRestoringDraft(false);
        setDraftReady(true);
        return;
      }
      try {
        const response = await getBidAutosave();
        if (canceled || !response.has_autosave || !response.payload) {
          return;
        }
        const formData = response.payload.form_data as Partial<BiddingWorkspaceDraft>;
        setPricingPath(LEGACY_SERVER_PATHS_ENABLED ? String(formData.pricing_path ?? readDefaultPricingFilePath(userId)) : "");
        setPricingSheet(String(formData.pricing_sheet ?? ""));
        const restoredPricingPolicy = String(formData.pricing_policy ?? "auto");
        setPricingPolicy(
          ["auto", "sell", "list", "net", "cost"].includes(restoredPricingPolicy)
            ? restoredPricingPolicy as PricingPolicy
            : "auto",
        );
        setProjectName(String(formData.project_name ?? ""));
        setBuildingHeight(String(formData.building_height ?? ""));
        setRoofArea(String(formData.roof_area ?? ""));
        setPerimeter(String(formData.perimeter ?? ""));
        setHasManualPerimeterOverride(Boolean(formData.has_manual_perimeter_override));
        setRoofLength(String(formData.roof_length ?? ""));
        setRoofWidth(String(formData.roof_width ?? ""));
        setNumCorners(String(formData.num_corners ?? "4"));
        setPreferredMaterial(String(formData.preferred_material ?? "copper"));
        setSelectedProfileId(String(formData.selected_profile_id ?? library.active_profile_id));
        setSelectedWorkerPresetId(String(formData.selected_worker_preset_id ?? ""));
        setSelectedSavedWorkerId(String(formData.selected_saved_worker_id ?? ""));

        const restoredWorkers = Array.isArray(formData.workers)
          ? (formData.workers as WorkerInput[]).filter((worker) => worker && typeof worker === "object")
          : [];
        setWorkers(restoredWorkers.length > 0 ? restoredWorkers : [{ ...EMPTY_WORKER_INPUT }]);

        setDraftSavedAt(response.updated_at ?? null);
        setDraftStatusMessage("Last draft restored.");
      } catch (err) {
        if (!canceled) {
          setDraftStatusMessage(err instanceof Error ? err.message : "Failed to restore last draft.");
        }
      } finally {
        if (!canceled) {
          setIsRestoringDraft(false);
          setDraftReady(true);
        }
      }
    };

    void restoreDraft();
    return () => {
      canceled = true;
    };
  }, [restoreDraftOnMount, userId]);

  const updateWorker = (index: number, patch: Partial<WorkerInput>) => {
    setWorkers((prev) =>
      prev.map((worker, i) => (i === index ? { ...worker, ...patch } : worker))
    );
    setAppliedWorkerPresetId("");
    setWorkerActionNotice(null);
  };

  const refreshBiddingProfileLibrary = () => {
    const latest = readBiddingProfileLibrary(userId);
    setProfileLibrary(latest);
    setSelectedProfileId(latest.active_profile_id);
    setError(null);
    return latest;
  };

  const handleBiddingProfileSelect = (profileId: string) => {
    const next = normalizeBiddingProfileLibrary({
      ...profileLibrary,
      active_profile_id: profileId,
    });
    setProfileLibrary(next);
    setSelectedProfileId(next.active_profile_id);
    writeBiddingProfileLibrary(userId, next);
    setError(null);
  };

  const refreshWorkerPresetLibrary = () => {
    const latest = readWorkerPresetLibrary(userId);
    setWorkerPresetLibrary(latest);
    if (!latest.presets.some((candidate) => candidate.preset_id === selectedWorkerPresetId)) {
      setSelectedWorkerPresetId("");
      setAppliedWorkerPresetId("");
    }
    setWorkerActionNotice(`Crew presets refreshed (${latest.presets.length}).`);
    setError(null);
    return latest;
  };

  const refreshSavedWorkerLibrary = () => {
    const latest = readSavedWorkerLibrary(userId);
    setSavedWorkerLibrary(latest);
    if (!latest.workers.some((candidate) => candidate.worker_id === selectedSavedWorkerId)) {
      setSelectedSavedWorkerId("");
      setAppliedSavedWorkerId("");
    }
    setWorkerActionNotice(`Saved workers refreshed (${latest.workers.length}).`);
    setError(null);
    return latest;
  };

  const handleWorkerPresetSelect = (presetId: string) => {
    setSelectedWorkerPresetId(presetId);
    setError(null);
    if (!presetId) {
      setAppliedWorkerPresetId("");
      setWorkerActionNotice(null);
      return;
    }
    const preset = workerPresetLibrary.presets.find((candidate) => candidate.preset_id === presetId);
    if (!preset) {
      setError("Selected worker preset was not found. Refresh presets and try again.");
      setAppliedWorkerPresetId("");
      return;
    }
    setWorkers(workerPresetWorkersToInputRows(preset.workers));
    setAppliedWorkerPresetId(presetId);
    setWorkerActionNotice(`Crew preset "${preset.name}" applied.`);
  };

  const handleSavedWorkerSelect = (workerId: string) => {
    setSelectedSavedWorkerId(workerId);
    setError(null);
    if (!workerId) {
      setAppliedSavedWorkerId("");
      setWorkerActionNotice(null);
      return;
    }
    const savedWorker = savedWorkerLibrary.workers.find((candidate) => candidate.worker_id === workerId);
    if (!savedWorker) {
      setError("Saved worker not found. Refresh saved workers and try again.");
      setAppliedSavedWorkerId("");
      return;
    }
    const row: WorkerInput = {
      name: savedWorker.name,
      wage_per_hour: String(savedWorker.wage_per_hour),
      hours: String(savedWorker.hours),
    };
    setWorkers((prev) => {
      const hasOnlyEmptyRow =
        prev.length === 1 &&
        !prev[0].name.trim() &&
        !prev[0].wage_per_hour.trim() &&
        !prev[0].hours.trim();
      return hasOnlyEmptyRow ? [row] : [...prev, row];
    });
    setAppliedSavedWorkerId(workerId);
    setWorkerActionNotice(`Saved worker "${savedWorker.name}" added.`);
  };

  const getSelectedProfile = (): NamedBiddingProfile => {
    const normalized = normalizeBiddingProfileLibrary({
      ...profileLibrary,
      active_profile_id: selectedProfileId,
    });
    if (normalized.active_profile_id !== selectedProfileId) {
      setSelectedProfileId(normalized.active_profile_id);
      setProfileLibrary(normalized);
      writeBiddingProfileLibrary(userId, normalized);
    }
    return getActiveBiddingProfile(normalized);
  };

  const getActiveProfileSettings = (): BiddingProfileSettings => {
    return getSelectedProfile().settings;
  };

  const handlePricingFileSelected = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const nativePath = getNativeFilePath(file);
    setPricingFile(file);
    setPricingPath(nativePath ?? file.name);
    setError(null);
    event.target.value = "";
  };

  const clearPricingFileSelection = () => {
    setPricingFile(null);
    setPricingPath("");
    setError(null);
  };

  const buildWorkersPayload = () =>
    workers
      .filter((worker) => worker.name.trim().length > 0)
      .map((worker) => ({
        name: worker.name.trim(),
        wage_per_hour: toNumber(worker.wage_per_hour) ?? 0,
        hours: toNumber(worker.hours) ?? 0,
      }));

  const derivedPerimeterFromDimensions = (() => {
    const lengthValue = toNumber(roofLength);
    const widthValue = toNumber(roofWidth);
    if (
      typeof lengthValue !== "number" ||
      typeof widthValue !== "number" ||
      lengthValue <= 0 ||
      widthValue <= 0
    ) {
      return null;
    }
    return 2 * (lengthValue + widthValue);
  })();

  const computedPerimeterValue = toNumber(perimeter) ?? derivedPerimeterFromDimensions;

  const formatFeetValue = (value: number) => {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/\.?0+$/, "");
  };

  useEffect(() => {
    if (hasManualPerimeterOverride || typeof derivedPerimeterFromDimensions !== "number") {
      return;
    }
    const nextValue = formatFeetValue(derivedPerimeterFromDimensions);
    if (perimeter !== nextValue) {
      setPerimeter(nextValue);
    }
  }, [derivedPerimeterFromDimensions, hasManualPerimeterOverride, perimeter]);

  useEffect(() => {
    if (hasManualPerimeterOverride) {
      return;
    }
    if (typeof derivedPerimeterFromDimensions === "number") {
      return;
    }
    if (perimeter) {
      setPerimeter("");
    }
  }, [derivedPerimeterFromDimensions, hasManualPerimeterOverride, perimeter]);

  const isCompletedFeetField = (value: string) => {
    const parsed = toNumber(value);
    return typeof parsed === "number" && parsed > 0;
  };

  const effectiveCornersValue = Math.max(1, Math.round(toNumber(numCorners) ?? 4));

  const manualDimensionGuidance = (() => {
    const heightValue = toNumber(buildingHeight);
    const roofAreaValue = toNumber(roofArea);
    const perimeterValue = toNumber(perimeter);
    if (
      typeof heightValue === "number" &&
      heightValue > 0 &&
      typeof roofAreaValue === "number" &&
      roofAreaValue > 0 &&
      typeof perimeterValue === "number" &&
      perimeterValue > 0
    ) {
      return "Ready: core manual dimensions are filled in.";
    }
    if (
      typeof heightValue === "number" &&
      heightValue > 0 &&
      typeof roofAreaValue === "number" &&
      roofAreaValue > 0 &&
      typeof derivedPerimeterFromDimensions === "number" &&
      derivedPerimeterFromDimensions > 0
    ) {
      return "Ready: perimeter will be calculated from roof length and roof width.";
    }
    return "Best results: enter height, roof area, corners, and either perimeter or both roof length and roof width.";
  })();

  const validateManualDimensions = (): string | null => {
    const heightValue = toNumber(buildingHeight);
    const roofAreaValue = toNumber(roofArea);
    const cornersValue = toNumber(numCorners);
    if (typeof heightValue !== "number" || heightValue <= 0) {
      return "Enter building height in feet.";
    }
    if (typeof roofAreaValue !== "number" || roofAreaValue <= 0) {
      return "Enter roof area in square feet.";
    }
    if (typeof cornersValue !== "number" || cornersValue < 1 || !Number.isInteger(cornersValue)) {
      return "Enter a whole number of roof corners.";
    }
    if (typeof computedPerimeterValue !== "number" || computedPerimeterValue <= 0) {
      return "Enter perimeter, or fill in both roof length and roof width so perimeter can be calculated.";
    }
    return null;
  };

  const resetBiddingWorkspace = (nextPricingPath?: string) => {
    reviewedInput.current = null;
    setMaterialSkus({});
    setPricingPath(nextPricingPath ?? readDefaultPricingFilePath(userId));
    setPricingSheet("");
    setPricingFile(null);
    setProjectName("");
    setBuildingHeight("");
    setRoofArea("");
    setPerimeter("");
    setHasManualPerimeterOverride(false);
    setRoofLength("");
    setRoofWidth("");
    setNumCorners("4");
    setPreferredMaterial("copper");
    setWorkers([{ ...EMPTY_WORKER_INPUT }]);
    setPreview(null);
    setError(null);
    setDraftStatusMessage(null);
    setDraftSavedAt(null);
    setSelectedWorkerPresetId("");
    setAppliedWorkerPresetId("");
    setSelectedSavedWorkerId("");
    setAppliedSavedWorkerId("");
    setWorkerActionNotice(null);
  };

  const buildWorkspaceDraft = (): BiddingWorkspaceDraft => ({
    project_name: projectName,
    pricing_path: pricingPath,
    pricing_sheet: pricingSheet,
    pricing_policy: pricingPolicy,
    building_height: buildingHeight,
    roof_area: roofArea,
    perimeter: perimeter,
    roof_length: roofLength,
    roof_width: roofWidth,
    num_corners: numCorners,
    preferred_material: preferredMaterial,
    selected_profile_id: selectedProfileId,
    selected_worker_preset_id: selectedWorkerPresetId,
    selected_saved_worker_id: selectedSavedWorkerId,
    workers,
    has_manual_perimeter_override: hasManualPerimeterOverride,
  });

  const hasMeaningfulWorkspaceDraft = (draft: BiddingWorkspaceDraft): boolean => {
    const trimmedPricingPath = draft.pricing_path.trim();
    const defaultPricingPath = readDefaultPricingFilePath(userId).trim();
    return Boolean(
      draft.project_name.trim() ||
        (trimmedPricingPath && trimmedPricingPath !== defaultPricingPath) ||
        draft.pricing_sheet.trim() ||
        draft.building_height.trim() ||
        draft.roof_area.trim() ||
        draft.perimeter.trim() ||
        draft.roof_length.trim() ||
        draft.roof_width.trim() ||
        draft.workers.some((worker) => worker.name.trim() || worker.wage_per_hour.trim() || worker.hours.trim()),
    );
  };

  const saveWorkspaceDraftNow = async (draft: BiddingWorkspaceDraft) => {
    const response = await saveBidAutosave({
      payload: {
        form_data: draft,
        summary: {
          project_name: draft.project_name.trim() || "Untitled Project",
        },
      },
    });
    setDraftSavedAt(response.updated_at ?? null);
    setDraftStatusMessage("Draft saved.");
  };

  const clearWorkspaceDraft = async () => {
    await clearBidAutosave();
    resetBiddingWorkspace();
  };

  const handleClearDraft = async () => {
    try {
      setError(null);
      await clearWorkspaceDraft();
      setDraftReady(true);
      setDraftStatusMessage("Draft cleared. Starting a new bid.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear draft.");
    }
  };

  useEffect(() => {
    if (!draftReady || isRestoringDraft) {
      return;
    }

    if (draftSaveTimerRef.current) {
      window.clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = null;
    }

    const draft = buildWorkspaceDraft();
    if (!hasMeaningfulWorkspaceDraft(draft)) {
      return;
    }

    draftSaveTimerRef.current = window.setTimeout(() => {
      void saveWorkspaceDraftNow(draft).catch((err) => {
        setDraftStatusMessage(err instanceof Error ? err.message : "Failed to save draft.");
      });
      draftSaveTimerRef.current = null;
    }, 900);

    return () => {
      if (draftSaveTimerRef.current) {
        window.clearTimeout(draftSaveTimerRef.current);
        draftSaveTimerRef.current = null;
      }
    };
  }, [
    buildingHeight,
    draftReady,
    hasManualPerimeterOverride,
    isRestoringDraft,
    numCorners,
    perimeter,
    preferredMaterial,
    pricingPath,
    pricingSheet,
    pricingPolicy,
    projectName,
    roofArea,
    roofLength,
    roofWidth,
    selectedProfileId,
    selectedSavedWorkerId,
    selectedWorkerPresetId,
    workers,
  ]);

  const buildSharedBidPayload = (profilePayload: BiddingProfileSettings) => ({
    pricing_sheet: pricingSheet.trim() || undefined,
    pricing_policy: pricingPolicy,
    compliance_code: "DUAL",
    project_data: {
      project_name: projectName.trim() || "Lightning Protection Bid",
      building_height_ft: toNumber(buildingHeight) ?? 0,
      roof_area_sqft: toNumber(roofArea) ?? 0,
      perimeter_ft: computedPerimeterValue,
      length_ft: toNumber(roofLength) ?? undefined,
      width_ft: toNumber(roofWidth) ?? undefined,
      num_corners: Math.max(1, Math.round(toNumber(numCorners) ?? 4)),
      preferred_material: preferredMaterial,
      has_metal_roof: false,
      material_skus: Object.fromEntries(
        Object.entries(materialSkus).filter(([, sku]) => sku.trim()).map(([role, sku]) => [role, sku.trim()]),
      ),
      material_markup_pct: profilePayload.material_markup_pct,
      labor_markup_pct: profilePayload.labor_markup_pct,
      overhead_pct: profilePayload.overhead_pct,
      profit_pct: profilePayload.profit_pct,
      commission_amount: profilePayload.commission_amount,
      tools_rental_amount: profilePayload.tools_rental_amount,
      tools_rental_type: profilePayload.tools_rental_type,
      shipping_amount: profilePayload.shipping_amount,
      use_tax_pct: profilePayload.use_tax_pct,
      minimum_bid_amount: profilePayload.minimum_bid_amount,
      rounding_increment: profilePayload.rounding_increment,
      rounding_mode: profilePayload.rounding_mode,
      custom_pricing_adjustments: profilePayload.custom_pricing_adjustments.map((item) => ({
        name: item.name,
        mode: item.mode,
        value: item.value,
      })),
    },
    workers: buildWorkersPayload(),
  });

  const quoteInputs = (payload: ReturnType<typeof buildSharedBidPayload>) =>
    JSON.stringify([pricingPath.trim(), payload]);
  const previewIsCurrent = !!preview && reviewedInput.current?.file === pricingFile &&
    reviewedInput.current.inputs === quoteInputs(buildSharedBidPayload(getActiveProfileSettings()));
  const canFinalize = previewIsCurrent && !preview?.missing_materials.length;
  const reviewedPayload = (profile: BiddingProfileSettings) => ({
    ...buildSharedBidPayload(profile),
    quote_digest: reviewedInput.current?.digest,
    confirmation_key: reviewedInput.current?.key,
  });

  const buildExportFileName = (extension: "xlsx" | "pdf"): string => {
    const candidate = preview?.project_name || projectName.trim() || "Lightning Protection Bid";
    const safeName = sanitizeFileName(candidate).replace(/_+/g, "_");
    const datePart = new Date().toISOString().slice(0, 10);
    return `${safeName || "Lightning_Protection_Bid"}_${datePart}.${extension}`;
  };

  const handlePreview = async (event: FormEvent) => {
    event.preventDefault();
    const trimmedPricingPath = pricingPath.trim();
    if (!pricingFile && !(LEGACY_SERVER_PATHS_ENABLED && trimmedPricingPath)) {
      setError("Choose a pricing file before previewing.");
      return;
    }
    const profilePayload = getActiveProfileSettings();
    const dimensionError = validateManualDimensions();
    if (dimensionError) {
      setError(dimensionError);
      return;
    }

    setIsBusy(true);
    setError(null);
    setExportNotice(null);

    try {
      const sharedPayload = buildSharedBidPayload(profilePayload);

      const payload = pricingFile
        ? await previewBidUpload(pricingFile, sharedPayload)
        : await previewBid({
            pricing_file_path: trimmedPricingPath,
            ...sharedPayload,
          });
      const key = reviewedInput.current?.digest === payload.quote_digest
        ? reviewedInput.current.key : crypto.randomUUID();
      reviewedInput.current = { file: pricingFile, inputs: quoteInputs(sharedPayload), key, digest: payload.quote_digest };
      setPreview(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmBidToJobs = async () => {
    if (!canFinalize) return;
    const trimmedPricingPath = pricingPath.trim();
    if (!pricingFile && !(LEGACY_SERVER_PATHS_ENABLED && trimmedPricingPath)) {
      setError("Choose a pricing file before confirming.");
      return;
    }

    const profilePayload = getActiveProfileSettings();
    const dimensionError = validateManualDimensions();
    if (dimensionError) {
      setError(dimensionError);
      return;
    }
    setIsConfirmingBid(true);
    setError(null);
    setExportNotice(null);

    try {
      const sharedPayload = reviewedPayload(profilePayload);
      const payload = pricingFile
        ? await confirmBidUpload(pricingFile, sharedPayload)
        : await confirmBid({
            pricing_file_path: trimmedPricingPath,
            ...sharedPayload,
          });
      await clearBidAutosave().catch(() => undefined);
      showExportNotice(
        "success",
        `Bid confirmed. Job #${payload.job_id} created in Awaiting Approval.`,
      );
      onOpenJobs();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to confirm bid.";
      setError(message);
      showExportNotice("error", message);
    } finally {
      setIsConfirmingBid(false);
    }
  };

  const handleExportExcel = async () => {
    if (!canFinalize) return;
    const trimmedPricingPath = pricingPath.trim();
    if (!pricingFile && !(LEGACY_SERVER_PATHS_ENABLED && trimmedPricingPath)) {
      setError("Choose a pricing file before exporting.");
      return;
    }

    const profilePayload = getActiveProfileSettings();
    const dimensionError = validateManualDimensions();
    if (dimensionError) {
      setError(dimensionError);
      return;
    }

    setIsExportingExcel(true);
    setError(null);
    setExportNotice(null);

    try {
      const sharedPayload = reviewedPayload(profilePayload);
      const filename = buildExportFileName("xlsx");
      const blob = pricingFile
        ? await exportBidExcelUpload(pricingFile, sharedPayload)
        : await exportBidExcel({
            pricing_file_path: trimmedPricingPath,
            ...sharedPayload,
          });
      const saveResult = await saveBlobWithDialog(filename, blob, {
        description: "Excel Workbook",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        extensions: [".xlsx"],
      });
      showExportNotice(
        "success",
        saveResult === "picker"
          ? `Excel saved: ${filename}`
          : `Excel exported to default download location: ${filename}`,
      );
    } catch (err) {
      if (isAbortError(err)) {
        showExportNotice("error", "Excel save canceled.");
        return;
      }
      setError(err instanceof Error ? err.message : "Excel export failed");
      showExportNotice("error", err instanceof Error ? err.message : "Excel export failed");
    } finally {
      setIsExportingExcel(false);
    }
  };

  const handleExportPdf = async () => {
    if (!canFinalize) return;
    const trimmedPricingPath = pricingPath.trim();
    if (!pricingFile && !(LEGACY_SERVER_PATHS_ENABLED && trimmedPricingPath)) {
      setError("Choose a pricing file before exporting.");
      return;
    }

    const profilePayload = getActiveProfileSettings();
    const dimensionError = validateManualDimensions();
    if (dimensionError) {
      setError(dimensionError);
      return;
    }

    setIsExportingPdf(true);
    setError(null);
    setExportNotice(null);

    try {
      const sharedPayload = reviewedPayload(profilePayload);
      const filename = buildExportFileName("pdf");
      const blob = pricingFile
        ? await exportBidPdfUpload(pricingFile, sharedPayload)
        : await exportBidPdf({
            pricing_file_path: trimmedPricingPath,
            ...sharedPayload,
          });
      const saveResult = await saveBlobWithDialog(filename, blob, {
        description: "PDF Document",
        mimeType: "application/pdf",
        extensions: [".pdf"],
      });
      showExportNotice(
        "success",
        saveResult === "picker"
          ? `PDF saved: ${filename}`
          : `PDF exported to default download location: ${filename}`,
      );
    } catch (err) {
      if (isAbortError(err)) {
        showExportNotice("error", "PDF save canceled.");
        return;
      }
      setError(err instanceof Error ? err.message : "PDF export failed");
      showExportNotice("error", err instanceof Error ? err.message : "PDF export failed");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const selectedBiddingProfile =
    profileLibrary.profiles.find((profile) => profile.profile_id === selectedProfileId) ??
    getActiveBiddingProfile(profileLibrary);
  const draftSavedAtLabel = draftSavedAt ? new Date(draftSavedAt).toLocaleString() : null;

  return (
    <section className="panel-stack">
      <article className="panel">
        <h2>Bidding Workspace</h2>
        <form className="form-grid" onSubmit={handlePreview}>
          <div className="full-width file-picker-stack">
            <h3>Source Files</h3>
            <div className="file-picker-row">
              <label>Vendor Pricing File</label>
              <div className="file-picker-controls">
                <input
                  value={pricingPath}
                  onChange={(e) => setPricingPath(e.target.value)}
                  readOnly={!LEGACY_SERVER_PATHS_ENABLED}
                  placeholder="Select Excel, CSV, or TSV pricing"
                  required={!pricingFile}
                />
                <button
                  className="nav-item compact"
                  type="button"
                  onClick={() => {
                    if (pricingFile || pricingPath.trim()) {
                      clearPricingFileSelection();
                      return;
                    }
                    pricingPickerRef.current?.click();
                  }}
                >
                  {pricingFile || pricingPath.trim() ? "Remove File" : "Choose File"}
                </button>
              </div>
            </div>


            <input
              ref={pricingPickerRef}
              type="file"
              accept=".xlsx,.xls,.xlsm,.csv,.tsv"
              onChange={handlePricingFileSelected}
              style={{ display: "none" }}
            />
            <p className="file-picker-hint">Upload a vendor pricing file. Enter building dimensions manually below.</p>
            <div className="draft-status-bar" aria-live="polite">
              <div className="draft-status-copy">
                <strong>{isRestoringDraft ? "Restoring last draft..." : draftStatusMessage || "Draft autosave is on."}</strong>
                {draftSavedAtLabel ? <span>Last saved {draftSavedAtLabel}</span> : null}
              </div>
              <button className="nav-item compact" type="button" onClick={() => void handleClearDraft()}>
                Start Fresh
              </button>
            </div>
          </div>

          <label>
            Sheet Name
            <input value={pricingSheet} onChange={(e) => setPricingSheet(e.target.value)} />
          </label>
          <label>
            Price Used for Bid
            <select value={pricingPolicy} onChange={(e) => setPricingPolicy(e.target.value as PricingPolicy)}>
              <option value="auto">Auto (customer price first)</option>
              <option value="sell">Sell / customer price</option>
              <option value="list">List / retail price</option>
              <option value="net">Net / dealer price</option>
              <option value="cost">Cost / purchase price</option>
            </select>
          </label>
          <label className="full-width">
            Project Name
            <input value={projectName} onChange={(e) => setProjectName(e.target.value)} />
          </label>
          <div className="full-width bidding-dimension-note">{manualDimensionGuidance}</div>
          <label>
            Building Height (ft)
            <input
              className={isCompletedFeetField(buildingHeight) ? "dimension-input-complete" : ""}
              value={buildingHeight}
              onChange={(e) => setBuildingHeight(e.target.value)}
              placeholder="Example: 35.5"
            />
          </label>
          <label>
            Roof Area (sqft)
            <input value={roofArea} onChange={(e) => setRoofArea(e.target.value)} placeholder="Example: 5200" />
          </label>
          <label>
            Roof Length (ft)
            <input
              className={isCompletedFeetField(roofLength) ? "dimension-input-complete" : ""}
              value={roofLength}
              onChange={(e) => setRoofLength(e.target.value)}
              placeholder="Optional helper"
            />
          </label>
          <label>
            Roof Width (ft)
            <input
              className={isCompletedFeetField(roofWidth) ? "dimension-input-complete" : ""}
              value={roofWidth}
              onChange={(e) => setRoofWidth(e.target.value)}
              placeholder="Optional helper"
            />
          </label>
          <label>
            <span className="dimension-label-row">
              <span>Perimeter (ft)</span>
              {!hasManualPerimeterOverride && derivedPerimeterFromDimensions ? (
                <span className="dimension-auto-badge">Auto</span>
              ) : null}
            </span>
            <input
              className={isCompletedFeetField(perimeter) ? "dimension-input-complete" : ""}
              value={perimeter}
              onChange={(e) => {
                const nextValue = e.target.value;
                setPerimeter(nextValue);
                setHasManualPerimeterOverride(nextValue.trim().length > 0);
              }}
              placeholder="Leave blank to calculate from length + width"
            />
            {hasManualPerimeterOverride ? (
              <small className="dimension-helper-note">
                Manual perimeter entered. Clear this field to switch back to auto-fill from length and width.
              </small>
            ) : derivedPerimeterFromDimensions ? (
              <small className="dimension-helper-note">
                Auto-filled from length and width: {formatFeetValue(derivedPerimeterFromDimensions)} ft
              </small>
            ) : (
              <small className="dimension-helper-note">Enter this directly if length and width are unknown.</small>
            )}
          </label>
          <div className="full-width advanced-dimensions-panel">
            <button
              className="advanced-dimensions-toggle"
              type="button"
              onClick={() => setShowAdvancedDimensions((prev) => !prev)}
            >
              {showAdvancedDimensions
                ? "Hide More Dimensions"
                : `More Dimensions (Corners: ${effectiveCornersValue})`}
            </button>
            <small className="dimension-helper-note advanced-dimensions-note">
              Roof corners are currently set to {effectiveCornersValue}. Leave this at 4 unless the roof has more
              outside corners than a simple rectangle.
            </small>
            {showAdvancedDimensions ? (
              <label className="advanced-dimensions-field">
                Roof Corners
                <input value={numCorners} onChange={(e) => setNumCorners(e.target.value)} />
              </label>
            ) : null}
          </div>


          <label>
            Preferred Material
            <select
              value={preferredMaterial}
              onChange={(e) => setPreferredMaterial(e.target.value)}
            >
              <option value="copper">Copper</option>
              <option value="aluminum">Aluminum</option>
            </select>
          </label>
          <div className="full-width bidding-runtime-profile">
            <div className="worker-preset-row">
              <label>
                Bidding Profile
                <select
                  value={selectedBiddingProfile.profile_id}
                  onChange={(e) => handleBiddingProfileSelect(e.target.value)}
                >
                  {profileLibrary.profiles.map((profile) => (
                    <option key={profile.profile_id} value={profile.profile_id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="nav-item compact" type="button" onClick={refreshBiddingProfileLibrary}>
                Refresh Profiles
              </button>
            </div>
            <p>
              Active bidding profile: <strong>{selectedBiddingProfile.name}</strong>
            </p>
            <p>Manage bidding profiles in Settings.</p>
          </div>

          <div className="full-width">
            <h3>Workers</h3>
            <div className="worker-preset-row">
              <label>
                Crew Preset
                <select
                  value={selectedWorkerPresetId}
                  onChange={(e) => handleWorkerPresetSelect(e.target.value)}
                >
                  <option value="">Select crew preset</option>
                  {workerPresetLibrary.presets.map((preset) => (
                    <option key={preset.preset_id} value={preset.preset_id}>
                      {preset.name}
                    </option>
                  ))}
                </select>
              </label>
              <button className="nav-item compact" type="button" onClick={refreshWorkerPresetLibrary}>
                Refresh Presets
              </button>
              <button
                className={`nav-item compact worker-status-chip ${
                  selectedWorkerPresetId && appliedWorkerPresetId === selectedWorkerPresetId ? "applied" : "pending"
                }`}
                type="button"
                disabled
              >
                {selectedWorkerPresetId && appliedWorkerPresetId === selectedWorkerPresetId
                  ? "Crew Preset Applied"
                  : "Select Crew Preset"}
              </button>
            </div>
            <div className="worker-preset-row">
              <label>
                Saved Worker
                <select
                  value={selectedSavedWorkerId}
                  onChange={(e) => handleSavedWorkerSelect(e.target.value)}
                >
                  <option value="">Select saved worker</option>
                  {savedWorkerLibrary.workers.map((worker) => (
                    <option key={worker.worker_id} value={worker.worker_id}>
                      {worker.name} ({money.format(worker.wage_per_hour)}/hr, {worker.hours}h)
                    </option>
                  ))}
                </select>
              </label>
              <button className="nav-item compact" type="button" onClick={refreshSavedWorkerLibrary}>
                Refresh Workers
              </button>
              <button
                className={`nav-item compact worker-status-chip ${
                  selectedSavedWorkerId && appliedSavedWorkerId === selectedSavedWorkerId ? "applied" : "pending"
                }`}
                type="button"
                disabled
              >
                {selectedSavedWorkerId && appliedSavedWorkerId === selectedSavedWorkerId
                  ? "Worker Added"
                  : "Select Saved Worker"}
              </button>
            </div>
            {workerActionNotice ? <p className="worker-action-note">{workerActionNotice}</p> : null}
            <div className="worker-grid">
              {workers.map((worker, index) => (
                <div key={index} className="worker-row">
                  <input
                    placeholder="Name"
                    value={worker.name}
                    onChange={(e) => updateWorker(index, { name: e.target.value })}
                  />
                  <input
                    placeholder="Wage/hour"
                    value={worker.wage_per_hour}
                    onChange={(e) => updateWorker(index, { wage_per_hour: e.target.value })}
                  />
                  <input
                    placeholder="Hours"
                    value={worker.hours}
                    onChange={(e) => updateWorker(index, { hours: e.target.value })}
                  />
                </div>
              ))}
            </div>
              <button
                className="nav-item compact"
                onClick={() => {
                  setWorkers((prev) => [...prev, { ...EMPTY_WORKER_INPUT }]);
                  setAppliedWorkerPresetId("");
                  setWorkerActionNotice(null);
                }}
                type="button"
              >
                Add Worker
            </button>
          </div>

          <div className="full-width action-row">
            <button className="nav-item" type="submit" disabled={isBusy}>
              {isBusy ? "Calculating..." : "Preview Bid"}
            </button>
          </div>
        </form>
      </article>

      {error ? <article className="panel error-panel"><p>{error}</p></article> : null}

      {preview ? (
        <article className="panel">
          <h2>Bid Preview Result</h2>
          <div className="preview-grid">
            <div>Project: {preview.project_name}</div>
            <div>Subtotal: {money.format(preview.subtotal)}</div>
            <div>Total With Markup: {money.format(preview.total_with_markup)}</div>
            <div>Final Bid: {money.format(preview.final_bid_amount)}</div>
            <div>Materials: {money.format(preview.material_total)}</div>
            <div>Labor: {money.format(preview.labor_total)}</div>
          </div>
          <details className="calc-explain-panel" open>
            <summary>Pricing File Import</summary>
            <div className="calc-explain-body">
              <div className="calc-inputs-grid">
                <div>Materials imported: {preview.pricing_import.items_imported.toLocaleString()}</div>
                <div>Sheets used: {preview.pricing_import.sheets_used.join(", ") || "None"}</div>
                <div>Price mode: {preview.pricing_import.price_policy}</div>
                <div>Mapping confidence: {Math.round(preview.pricing_import.confidence * 100)}%</div>
                <div>List prices found: {preview.pricing_import.price_coverage.list_price ?? 0}</div>
                <div>Sell prices found: {preview.pricing_import.price_coverage.sell_price ?? 0}</div>
                <div>Net prices found: {preview.pricing_import.price_coverage.net_price ?? 0}</div>
                <div>Cost prices found: {preview.pricing_import.price_coverage.cost_price ?? 0}</div>
              </div>
              {preview.pricing_import.sheet_details.map((sheet) => (
                <p key={sheet.sheet}>
                  <strong>{sheet.sheet}</strong>: header row {sheet.header_row}; {sheet.items_imported.toLocaleString()} items; {Object.entries(sheet.mapped_columns).map(([field, column]) => `${field} → ${column}`).join(", ")}
                </p>
              ))}
              {preview.pricing_import.warnings.map((warning, index) => (
                <p className="error-panel" key={`${warning}-${index}`}>{warning}</p>
              ))}
            </div>
          </details>
          <details className="calc-explain-panel" open>
            <summary>Explain Calculation</summary>
            <div className="calc-explain-body">
              <div className="calc-explain-totals">
                <p>Before Floor/Rounding: {money.format(preview.calculation_breakdown.totals.final_before_floor_rounding)}</p>
                <p>Minimum Floor Adj: {money.format(preview.calculation_breakdown.totals.minimum_floor_adjustment)}</p>
                <p>Rounding Adj: {money.format(preview.calculation_breakdown.totals.rounding_adjustment)}</p>
                <p><strong>Final Bid: {money.format(preview.calculation_breakdown.totals.final_bid_amount)}</strong></p>
              </div>

              <ul className="calc-line-list">
                {preview.calculation_breakdown.line_items.map((item) => (
                  <li key={item.key}>
                    <span>{item.label}</span>
                    <strong>{money.format(item.amount)}</strong>
                  </li>
                ))}
              </ul>

              {preview.calculation_breakdown.custom_adjustments.length > 0 ? (
                <div className="calc-custom-list">
                  <h4>Custom Pricing Boxes Applied</h4>
                  <ul>
                    {preview.calculation_breakdown.custom_adjustments.map((item, index) => (
                      <li key={`${item.name}-${index}`}>
                        <span>
                          {item.name} ({item.mode === "%" ? `${item.value}% of subtotal` : money.format(item.value)})
                        </span>
                        <strong>{money.format(item.applied_amount)}</strong>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              <details className="calc-inputs-panel">
                <summary>Profile Inputs Used</summary>
                <div className="calc-inputs-grid">
                  <div>Labor markup: {preview.calculation_breakdown.inputs.labor_markup_pct}%</div>
                  <div>Overhead: {preview.calculation_breakdown.inputs.overhead_pct}%</div>
                  <div>Profit: {preview.calculation_breakdown.inputs.profit_pct}%</div>
                  <div>Use tax: {preview.calculation_breakdown.inputs.use_tax_pct}%</div>
                  <div>Tools/rental: {preview.calculation_breakdown.inputs.tools_rental_amount}{preview.calculation_breakdown.inputs.tools_rental_type}</div>
                  <div>Minimum bid: {money.format(preview.calculation_breakdown.inputs.minimum_bid_amount)}</div>
                  <div>Rounding mode: {preview.calculation_breakdown.inputs.rounding_mode}</div>
                  <div>Rounding increment: {money.format(preview.calculation_breakdown.inputs.rounding_increment)}</div>
                </div>
              </details>
            </div>
          </details>
          <h3>Sections</h3>
          {!previewIsCurrent && <p role="status">Quote inputs changed. Preview again before confirming or exporting.</p>}
          {preview.missing_materials.length > 0 && (
            <p role="alert">Missing prices: {preview.missing_materials.join(", ")}. Update the price list or enter matching catalog SKUs below, then preview again.</p>
          )}
          <details>
            <summary>Correct material matches</summary>
            <div className="form-grid">
              {Object.entries({ air_terminals: "Air terminals", conductors: "Conductor cable", supports: "Cable supports", grounding: "Ground rods", bonding: "Bonding wire" }).map(([role, label]) => (
                <label key={role}>{label} SKU
                  <input value={materialSkus[role] ?? ""} placeholder="Automatic match"
                    onChange={(event) => setMaterialSkus({ ...materialSkus, [role]: event.target.value })} />
                </label>
              ))}
            </div>
          </details>
          <ul className="job-list">
            {preview.sections.map((section) => (
              <li key={section.name}>
                <div className="job-primary">
                  <strong>{section.name}</strong>
                  <span>{section.items} items</span>
                  {section.materials.map((item, index) => (
                    <span key={`${item.sku}-${index}`}>
                      {item.sku} · {item.name} · {item.quantity.toLocaleString()} {item.unit ?? "units"} × ${item.unit_price.toFixed(2)}
                    </span>
                  ))}
                </div>
                <div className="job-secondary">
                  <span>{money.format(section.material_total)}</span>
                  <span>{money.format(section.section_total)}</span>
                </div>
              </li>
            ))}
          </ul>
          {exportNotice ? (
            <p
              className={`export-notice ${exportNotice.kind}`}
              role={exportNotice.kind === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {exportNotice.message}
            </p>
          ) : null}
          <div className="action-row export-actions">
            <button
              className="nav-item"
              type="button"
              onClick={() => void handleConfirmBidToJobs()}
              disabled={!canFinalize || isBusy || isConfirmingBid || isExportingExcel || isExportingPdf}
            >
              {isConfirmingBid ? "Confirming..." : "Confirm Bid to Jobs"}
            </button>
            <button
              className="nav-item"
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={!canFinalize || isBusy || isConfirmingBid || isExportingExcel || isExportingPdf}
            >
              {isExportingExcel ? "Exporting Excel..." : "Export Excel"}
            </button>
            <button
              className="nav-item"
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={!canFinalize || isBusy || isConfirmingBid || isExportingExcel || isExportingPdf}
            >
              {isExportingPdf ? "Exporting PDF..." : "Export Proposal PDF"}
            </button>
          </div>
        </article>
      ) : null}
    </section>
  );
}

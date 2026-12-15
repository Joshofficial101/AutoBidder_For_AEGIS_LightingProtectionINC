
export function sanitizeFileName(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "_");
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function encodeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  const text = String(value);
  if (/["\r\n,]/.test(text)) {
    return `"${text.replace(/"/g, "\"\"")}"`;
  }
  return text;
}

export async function saveCsvWithDialog(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): Promise<SaveBlobResult> {
  const lines: string[] = [headers.map((header) => encodeCsvCell(header)).join(",")];
  for (const row of rows) {
    lines.push(row.map((value) => encodeCsvCell(value)).join(","));
  }
  const csvText = `${lines.join("\r\n")}\r\n`;
  return saveBlobWithDialog(
    filename,
    new Blob([csvText], { type: "text/csv;charset=utf-8;" }),
    {
      description: "CSV File",
      mimeType: "text/csv",
      extensions: [".csv"],
    },
  );
}

type SavePickerTypeDescriptor = {
  description: string;
  mimeType: string;
  extensions: string[];
};

type SavePickerOptions = {
  suggestedName?: string;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
};

type SavePickerWritable = {
  write(data: Blob): Promise<void>;
  close(): Promise<void>;
};

type SavePickerHandle = {
  createWritable(): Promise<SavePickerWritable>;
};

type SavePickerFunction = (options?: SavePickerOptions) => Promise<SavePickerHandle>;

type SaveBlobResult = "picker" | "fallback";

export type SpreadsheetSheet = {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null | undefined>>;
};

export async function saveBlobWithDialog(
  filename: string,
  blob: Blob,
  descriptor: SavePickerTypeDescriptor,
): Promise<SaveBlobResult> {
  const picker = (window as Window & { showSaveFilePicker?: SavePickerFunction }).showSaveFilePicker;
  if (typeof picker !== "function") {
    downloadBlob(filename, blob);
    return "fallback";
  }

  try {
    const handle = await picker({
      suggestedName: filename,
      types: [
        {
          description: descriptor.description,
          accept: {
            [descriptor.mimeType]: descriptor.extensions,
          },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "picker";
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw err;
    }
    downloadBlob(filename, blob);
    return "fallback";
  }
}

export function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === "AbortError";
  }
  return err instanceof Error && err.name === "AbortError";
}
export function getNativeFilePath(file: File): string | null {
  const candidate = (file as File & { path?: string }).path;
  if (typeof candidate === "string" && candidate.trim()) {
    return candidate.trim();
  }
  return null;
}

type TauriInvokeFn = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

export async function pickExcelFilePathFromDesktop(): Promise<string | null> {
  const invoke = (window as Window & { __TAURI_INTERNALS__?: { invoke?: TauriInvokeFn } }).__TAURI_INTERNALS__?.invoke;
  if (typeof invoke !== "function") {
    return null;
  }
  try {
    const result = await invoke("pick_excel_file");
    if (typeof result !== "string") {
      return null;
    }
    const normalized = result.trim();
    return normalized.length > 0 ? normalized : null;
  } catch {
    return null;
  }
}

// Client-side file preview for the upload flow — parses CSV/JSON locally and
// XLSX via SheetJS (dynamically imported only when an Excel file is picked).

export interface LocalPreview {
  columns: string[];
  rows: (string | null)[][];
  totalRows: number | null;
}

const MAX_PREVIEW_ROWS = 5;
const MAX_CELL = 80;

function clip(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = typeof v === "object" ? JSON.stringify(v) : String(v);
  return s.length > MAX_CELL ? `${s.slice(0, MAX_CELL)}…` : s;
}

function parseCsv(text: string): LocalPreview | null {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((v) => v.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((v) => v.trim() !== "")) rows.push(row);
  if (rows.length < 2) return null;
  const [header, ...body] = rows;
  const columns = (header ?? []).map((h, i) => h.trim() || `Column ${i + 1}`);
  return {
    columns,
    rows: body.slice(0, MAX_PREVIEW_ROWS).map((r) => columns.map((_, i) => clip(r[i] ?? null))),
    totalRows: Math.max(body.length, 0),
  };
}

function asRecordArray(v: unknown): Record<string, unknown>[] | null {
  if (!Array.isArray(v)) return null;
  const recs = v.filter(
    (r): r is Record<string, unknown> => !!r && typeof r === "object" && !Array.isArray(r),
  );
  return recs.length ? recs : null;
}

function parseJson(text: string): LocalPreview | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  const recs =
    asRecordArray(data) ??
    asRecordArray((data as Record<string, unknown>)?.["data"]) ??
    asRecordArray((data as Record<string, unknown>)?.["rows"]) ??
    asRecordArray((data as Record<string, unknown>)?.["records"]);
  if (!recs) return null;
  const columns: string[] = [];
  for (const r of recs.slice(0, 50)) {
    for (const k of Object.keys(r)) if (!columns.includes(k)) columns.push(k);
  }
  if (!columns.length) return null;
  return {
    columns,
    rows: recs.slice(0, MAX_PREVIEW_ROWS).map((r) => columns.map((c) => clip(r[c]))),
    totalRows: recs.length,
  };
}

async function parseExcel(file: File): Promise<LocalPreview | null> {
  const XLSX = await import("xlsx");
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheetName = wb.SheetNames[0];
  const sheet = sheetName ? wb.Sheets[sheetName] : undefined;
  if (!sheet) return null;
  // header:1 → array-of-arrays; first row becomes the column names.
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    raw: false,
    defval: "",
  });
  if (grid.length < 2) return null;
  const header = (grid[0] ?? []).map((h, i) => clip(h) || `Column ${i + 1}`);
  const body = grid.slice(1).filter((r) => r.some((c) => clip(c) !== null));
  return {
    columns: header,
    rows: body.slice(0, MAX_PREVIEW_ROWS).map((r) => header.map((_, i) => clip(r[i] ?? null))),
    totalRows: Math.max(body.length, 0),
  };
}

export async function previewLocalFile(file: File): Promise<LocalPreview | null> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".xlsx") || name.endsWith(".xls")) return parseExcel(file);
  const text = await file.text();
  if (name.endsWith(".json")) return parseJson(text);
  return parseCsv(text);
}

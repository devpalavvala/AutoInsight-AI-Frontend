import { apiFetch, type OpenApiDoc } from "./client";

// Module 32 — AutoML operations on the existing FastAPI backend.
// All operations are discovered from /openapi.json at runtime; request fields
// are read from the schema's requestBody definition when available.

export interface AutomlOp {
  method: string;
  /** Path template as declared in the schema, e.g. /api/v1/.../{dataset_id}/automl/train */
  template: string;
  summary: string;
  /** Declared body content types, e.g. ["multipart/form-data"]. */
  contentTypes: string[];
  /** Property names declared in the request body schema, if resolvable. */
  bodyFields: string[];
}

export interface AutomlOps {
  train?: AutomlOp;
  predict?: AutomlOp;
  models?: AutomlOp;
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function describeOp(op: Record<string, unknown>): { summary: string } {
  const s = op["summary"];
  const id = op["operationId"];
  return { summary: typeof s === "string" ? s : typeof id === "string" ? id : "" };
}

/** Resolve a $ref schema to its property names (one level deep is enough). */
function bodyFieldsOf(
  doc: OpenApiDoc,
  op: Record<string, unknown>,
): { contentTypes: string[]; fields: string[] } {
  const body = asRecord(op["requestBody"]);
  const content = asRecord(body?.["content"]);
  const contentTypes = content ? Object.keys(content) : [];
  const fields: string[] = [];
  for (const ct of contentTypes) {
    const media = asRecord(content?.[ct]);
    const schema = asRecord(media?.["schema"]);
    if (!schema) continue;
    let props = asRecord(schema["properties"]);
    const ref = schema["$ref"];
    if (!props && typeof ref === "string") {
      const name = ref.split("/").pop() ?? "";
      const resolved = asRecord(asRecord(doc.components)?.["schemas"]);
      const target = asRecord(asRecord(resolved?.[name] as unknown) ?? null);
      props = asRecord(target?.["properties"]);
    }
    if (props) fields.push(...Object.keys(props));
    if (fields.length) break;
  }
  return { contentTypes, fields };
}

function toOp(
  doc: OpenApiDoc,
  path: string,
  method: string,
  op: Record<string, unknown>,
): AutomlOp {
  const { summary } = describeOp(op);
  const { contentTypes, fields } = bodyFieldsOf(doc, op);
  return {
    method: method.toUpperCase(),
    template: path,
    summary,
    contentTypes,
    bodyFields: fields,
  };
}

/** Discover train / predict / model-list operations from the schema. */
export function discoverAutomlOps(doc: OpenApiDoc | undefined): AutomlOps {
  const ops: AutomlOps = {};
  if (!doc?.paths) return ops;
  for (const [path, methods] of Object.entries(doc.paths)) {
    for (const [method, raw] of Object.entries(methods ?? {})) {
      const op = asRecord(raw);
      if (!op) continue;
      const m = method.toUpperCase();
      const hay = `${path} ${describeOp(op).summary}`;
      if (m === "POST" && /train/i.test(hay) && /dataset/i.test(path)) {
        ops.train ??= toOp(doc, path, method, op);
      } else if (m === "POST" && /predict/i.test(hay)) {
        // Prefer the dataset-scoped predict route; the file-upload variant
        // (/automl/predict) cannot run against stored datasets.
        if (/dataset/i.test(path) || !ops.predict) ops.predict = toOp(doc, path, method, op);
      } else if (m === "GET" && /models?\/?$/i.test(path) && !/\{[^}]+\}/.test(path)) {
        ops.models ??= toOp(doc, path, method, op);
      }
    }
  }
  return ops;
}

/** Substitute path params: dataset-ish params get datasetId, model-ish get modelId. */
export function fillOpPath(
  op: AutomlOp,
  ids: { datasetId?: string | undefined; modelId?: string | undefined },
): string {
  return op.template.replace(/\{([^}]+)\}/g, (_, name: string) => {
    if (/model/i.test(name)) return encodeURIComponent(ids.modelId ?? "");
    if (/dataset|data_?id|file/i.test(name)) return encodeURIComponent(ids.datasetId ?? "");
    return encodeURIComponent(ids.datasetId ?? ids.modelId ?? "");
  });
}

function buildForm(
  fields: Record<string, string | Blob>,
  contentTypes: string[],
): FormData | URLSearchParams {
  if (contentTypes.some((c) => c.includes("multipart"))) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return fd;
  }
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string") qs.set(k, v);
  return qs;
}

export interface TrainParams {
  datasetId: string;
  targetColumn: string;
  taskType: string; // "auto" | "classification" | "regression"
}

export async function trainModel(ops: AutomlOps, params: TrainParams): Promise<unknown> {
  if (!ops.train) throw new Error("No training endpoint found in the API schema.");
  const path = fillOpPath(ops.train, { datasetId: params.datasetId });
  const fields: Record<string, string | Blob> = {};
  const names = ops.train.bodyFields.length ? ops.train.bodyFields : ["target_column", "task_type"];
  for (const name of names) {
    const key = name.toLowerCase();
    if (/target/.test(key)) fields[name] = params.targetColumn;
    else if (/task|type/.test(key)) fields[name] = params.taskType;
    else fields[name] = params.taskType === "auto" ? "" : params.taskType;
  }
  // Guarantee the documented fields exist even if schema fields differ.
  if (!Object.keys(fields).some((k) => /target/i.test(k)))
    fields["target_column"] = params.targetColumn;
  if (!Object.keys(fields).some((k) => /task|type/i.test(k))) fields["task_type"] = params.taskType;
  const separator = path.includes("?") ? "&" : "?";
  return apiFetch(`${path}${separator}dataset_version=cleaned`, {
    method: "POST",
    body: buildForm(fields, ops.train.contentTypes),
  });
}

export async function listModels(ops: AutomlOps): Promise<unknown> {
  if (!ops.models) throw new Error("No model-list endpoint found in the API schema.");
  return apiFetch(fillOpPath(ops.models, {}));
}

export interface PredictParams {
  modelId: string;
  datasetId?: string | undefined;
  file?: File | undefined;
}

export async function predictModel(ops: AutomlOps, params: PredictParams): Promise<unknown> {
  if (!ops.predict) throw new Error("No prediction endpoint found in the API schema.");
  const path = fillOpPath(ops.predict, { datasetId: params.datasetId, modelId: params.modelId });
  const separator = path.includes("?") ? "&" : "?";
  const cleanedPath = `${path}${separator}dataset_version=cleaned`;
  const fields: Record<string, string | Blob> = { model_id: params.modelId };
  const names = ops.predict.bodyFields;
  for (const name of names) {
    const key = name.toLowerCase();
    if (/model/.test(key)) fields[name] = params.modelId;
    else if (/dataset|data_?id/.test(key) && params.datasetId) fields[name] = params.datasetId;
    else if (/file|upload/.test(key) && params.file) fields[name] = params.file;
  }
  if (params.datasetId && !Object.keys(fields).some((k) => /dataset|data_?id/i.test(k))) {
    fields["dataset_id"] = params.datasetId;
  }
  if (params.file && ops.predict.contentTypes.some((c) => c.includes("multipart"))) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.append(k, v);
    return apiFetch(cleanedPath, { method: "POST", body: fd });
  }
  if (params.file) fields["file"] = params.file;
  return apiFetch(cleanedPath, { method: "POST", body: buildForm(fields, ops.predict.contentTypes) });
}

/* ---------- response normalization (shape-tolerant, no invented fields) ---------- */

export interface CandidateModel {
  name: string;
  status: string;
  metrics: Record<string, number>;
  hyperparameters: Record<string, unknown>;
  cvFolds: number | null;
  cvScore: number | null;
  trainRows: number | null;
  testRows: number | null;
  raw: unknown;
}

export interface TrainingResult {
  taskType: string | null;
  selectedModel: string | null;
  modelId: string | null;
  targetColumn: string | null;
  candidates: CandidateModel[];
  metrics: Record<string, number>;
  featureImportance: { name: string; value: number }[];
  permutationImportance: { name: string; value: number }[];
  confusionMatrix: { labels: string[]; values: number[][] } | null;
  classificationReport: Record<string, unknown> | null;
  raw: unknown;
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

function findKey(obj: Record<string, unknown>, re: RegExp): unknown {
  const key = Object.keys(obj).find((k) => re.test(k));
  return key ? obj[key] : undefined;
}

function toPairs(v: unknown): { name: string; value: number }[] {
  const out: { name: string; value: number }[] = [];
  const obj = asRecord(v);
  if (obj) {
    for (const [k, val] of Object.entries(obj)) {
      const n = num(val);
      if (n !== null) out.push({ name: k, value: n });
    }
    return out;
  }
  for (const item of asArray(v)) {
    const rec = asRecord(item);
    if (!rec) continue;
    const name = str(rec["feature"] ?? rec["name"] ?? rec["variable"] ?? rec["column"]);
    const value = num(rec["importance"] ?? rec["value"] ?? rec["score"] ?? rec["perm_importance"]);
    if (name && value !== null) out.push({ name, value });
  }
  return out;
}

function toConfusion(v: unknown): TrainingResult["confusionMatrix"] {
  const obj = asRecord(v);
  const matrix = obj ? (obj["matrix"] ?? obj["confusion_matrix"] ?? obj["data"] ?? v) : v;
  if (!Array.isArray(matrix)) return null;
  const rows = matrix as unknown[];
  if (!rows.every((r) => Array.isArray(r))) return null;
  const values = rows.map((r) => (r as unknown[]).map((c) => num(c) ?? 0));
  const labelsRaw = obj ? (obj["labels"] ?? obj["classes"] ?? obj["class_labels"]) : undefined;
  const labels = Array.isArray(labelsRaw)
    ? labelsRaw.map((l) => String(l))
    : values.map((_, i) => `Class ${i + 1}`);
  return { labels, values };
}

function normalizeCandidate(raw: unknown, index: number): CandidateModel {
  const obj = asRecord(raw) ?? {};
  const metricsRaw = asRecord(obj["metrics"] ?? obj["scores"] ?? obj["evaluation"]) ?? {};
  const metrics: Record<string, number> = {};
  for (const [k, v] of Object.entries(metricsRaw)) {
    const n = num(v);
    if (n !== null) metrics[k] = n;
  }
  // Flatten one level of nested metric objects (e.g. metrics.accuracy).
  for (const [k, v] of Object.entries(obj)) {
    if (/metric|score|eval/i.test(k)) {
      const nested = asRecord(v);
      if (nested)
        for (const [nk, nv] of Object.entries(nested)) {
          const n = num(nv);
          if (n !== null) metrics[nk] = n;
        }
    }
  }
  const hp = asRecord(
    obj["hyperparameters"] ?? obj["params"] ?? obj["best_params"] ?? obj["best_parameters"],
  );
  // Harvest standalone numeric score fields (e.g. cv_score, rmse) as metrics.
  for (const [k, v] of Object.entries(obj)) {
    if (/score|metric|f1|accuracy|rmse|mae|r2|precision|recall/i.test(k)) {
      const n = num(v);
      if (n !== null) metrics[k] = n;
    }
  }
  return {
    name:
      str(obj["model"] ?? obj["name"] ?? obj["algorithm"] ?? obj["estimator"]) ??
      `Model ${index + 1}`,
    status:
      str(obj["status"] ?? obj["state"] ?? obj["result"]) ??
      (obj["error"] ? "failed" : "completed"),
    metrics,
    hyperparameters: hp ?? {},
    cvFolds: num(obj["cv_folds"] ?? obj["folds"] ?? obj["n_splits"]),
    cvScore: num(obj["cv_score"] ?? obj["mean_cv_score"] ?? obj["cv_mean"]),
    trainRows: num(obj["train_rows"] ?? obj["train_size"] ?? obj["n_train"]),
    testRows: num(obj["test_rows"] ?? obj["test_size"] ?? obj["n_test"]),
    raw,
  };
}

export function normalizeTrainingResult(payload: unknown): TrainingResult {
  const outer = asRecord(payload) ?? {};
  // Backend envelope: {success, dataset_id, automl_results: {...}} — descend
  // into the module payload before extracting fields.
  const inner = asRecord(
    findKey(outer, /automl_?results?|training_?results?|train_?results?|output|payload/i),
  );
  const root = inner ?? outer;
  const candidatesRaw =
    findKey(root, /candidates?|models?|results?|leaderboard/i) ??
    (asArray(payload).length ? payload : null);
  const candidates = asArray(candidatesRaw)
    .map((c, i) => normalizeCandidate(c, i))
    .filter((c) => Object.keys(c.metrics).length > 0 || c.status || c.hyperparameters);

  // Backend returns best_model_metrics; confusion_matrix,
  // class_labels and classification_report live inside it.
  const metricsRaw =
    asRecord(
      root["metrics"] ??
        root["best_metrics"] ??
        root["best_model_metrics"] ??
        root["evaluation_metrics"],
    ) ?? {};
  const metrics: Record<string, number> = {};
  for (const [k, v] of Object.entries(metricsRaw)) {
    const n = num(v);
    if (n !== null) metrics[k] = n;
  }

  const selected =
    str(
      root["selected_model"] ??
        root["best_model"] ??
        root["model_name"] ??
        root["model"] ??
        root["chosen_model"],
    ) ??
    candidates.find((c) => /success|complete|ok/i.test(c.status))?.name ??
    null;

  // Feature importance may be nested under explainable_ai / xai payloads.
  const explain = asRecord(findKey(root, /explain|xai|interpret/i));
  const fi =
    findKey(root, /feature_?importance|impurity|gain/i) ??
    (explain ? findKey(explain, /feature_?importance|importance|impurity|gain/i) : undefined);
  const pi =
    findKey(root, /permutation/i) ?? (explain ? findKey(explain, /permutation/i) : undefined);
  const cmRaw =
    findKey(root, /confusion/i) ??
    findKey(metricsRaw, /confusion/) ??
    metricsRaw["confusion_matrix"];
  const cm = toConfusion(
    asRecord(cmRaw)
      ? cmRaw
      : { matrix: cmRaw, labels: metricsRaw["class_labels"] ?? metricsRaw["labels"] },
  );
  const report =
    asRecord(findKey(root, /classification_?report|class_report/i)) ??
    asRecord(findKey(metricsRaw, /classification_?report|class_report/i));

  return {
    taskType: str(root["task_type"] ?? root["task"] ?? root["problem_type"]),
    selectedModel: selected,
    modelId: str(root["model_id"] ?? root["id"]),
    targetColumn: str(root["target_column"] ?? root["target"]),
    candidates,
    metrics,
    featureImportance: toPairs(fi),
    permutationImportance: toPairs(pi),
    confusionMatrix: cm,
    classificationReport: report,
    raw: payload,
  };
}

/* ---------- saved model normalization ---------- */

export interface SavedModel {
  id: string;
  name: string;
  taskType: string | null;
  datasetId: string | null;
  targetColumn: string | null;
  metrics: Record<string, number>;
  trainedAt: string | null;
  raw: unknown;
}

export function normalizeModels(payload: unknown): SavedModel[] {
  let current = payload;
  for (let i = 0; i < 4; i++) {
    const obj = asRecord(current);
    if (!obj) break;
    const key = Object.keys(obj).find((k) => /models?|data|items|results/i.test(k));
    if (key && Object.keys(obj).length <= 4) {
      current = obj[key];
      continue;
    }
    break;
  }
  const arr = asArray(current);
  return arr
    .map((item) => {
      const obj = asRecord(item);
      if (!obj) return null;
      const metricsRaw = asRecord(obj["metrics"] ?? obj["scores"]) ?? {};
      const metrics: Record<string, number> = {};
      for (const [k, v] of Object.entries(metricsRaw)) {
        const n = num(v);
        if (n !== null) metrics[k] = n;
      }
      return {
        id: str(obj["id"] ?? obj["model_id"] ?? obj["job_id"]) ?? "",
        name: str(obj["name"] ?? obj["model"] ?? obj["model_name"]) ?? "Unnamed model",
        taskType: str(obj["task_type"] ?? obj["task"] ?? obj["problem_type"]),
        datasetId: str(obj["dataset_id"] ?? obj["dataset"]),
        targetColumn: str(obj["target_column"] ?? obj["target"]),
        metrics,
        trainedAt:
          str(obj["trained_at"] ?? obj["created_at"] ?? obj["timestamp"] ?? obj["date"]) ?? null,
        raw: item,
      } satisfies SavedModel;
    })
    .filter((m): m is SavedModel => m !== null && m.id !== "");
}

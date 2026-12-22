import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const METRIC_LABELS: Record<string, string> = {
  rmse: "RMSE",
  mae: "MAE",
  mse: "MSE",
  r2: "R²",
  mape: "MAPE",
  f1: "F1",
  weighted_f1: "Weighted F1",
  f1_weighted: "Weighted F1",
  accuracy: "Accuracy",
  precision: "Precision",
  recall: "Recall",
  roc_auc: "ROC AUC",
  auc: "AUC",
};

/** Human-readable label for backend metric keys (rmse → RMSE, weighted_f1 → Weighted F1). */
export function metricLabel(key: string): string {
  return METRIC_LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

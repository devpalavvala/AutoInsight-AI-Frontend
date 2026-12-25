// Local activity log — records user actions that have no backend event
// (downloads, exports) so they can surface in the dashboard activity feed
// and notification center alongside API-backed items.

import { toast } from "sonner";

export interface LocalActivityEvent {
  id: string;
  title: string;
  detail?: string;
  at: string;
  to?: string;
}

const KEY = "autointel.activityLog";
const MAX_EVENTS = 50;
const EVENT_NAME = "autointel:activity";

export function readActivityLog(): LocalActivityEvent[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as LocalActivityEvent[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordActivity(entry: { title: string; detail?: string; to?: string }): void {
  try {
    const event: LocalActivityEvent = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      at: new Date().toISOString(),
      ...entry,
    };
    const next = [event, ...readActivityLog()].slice(0, MAX_EVENTS);
    localStorage.setItem(KEY, JSON.stringify(next));
    window.dispatchEvent(new Event(EVENT_NAME));
  } catch {
    /* storage unavailable */
  }
}

/** Record a download/export and pop a toast with the details. */
export function notifyDownload(entry: { title: string; detail?: string; to?: string }): void {
  recordActivity(entry);
  toast.success(entry.title, {
    description: entry.detail || "Your file has been downloaded.",
  });
}

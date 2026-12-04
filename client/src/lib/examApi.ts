import {
  buildExamBatch,
  buildExamIndex,
  type ExamBatchId,
  type ExamBatchResponse,
  type ExamIndexResponse,
  type ExamPortalDataset,
} from "@shared/exams";
import {
  readCachedExamBatch,
  readCachedExamIndex,
  saveCachedExamBatch,
  saveCachedExamIndex,
} from "@/lib/prefs";

const base = import.meta.env.VITE_API_URL?.replace(/\/$/, "") ?? "";

async function loadBundledFallback(): Promise<ExamPortalDataset> {
  const mod = await import("@/data/exams.json");
  return mod.default as ExamPortalDataset;
}

export async function fetchExamIndex(): Promise<ExamIndexResponse> {
  const url = new URL(`${base}/api/exams`, window.location.origin);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url.toString(), { credentials: "include", signal: controller.signal });
    if (response.ok) {
      const data = (await response.json()) as ExamIndexResponse;
      if (Array.isArray(data?.directory)) {
        saveCachedExamIndex(data);
        return data;
      }
    }
  } catch {
    // Fall back to local cache or static fallback below.
  } finally {
    window.clearTimeout(timer);
  }

  const cached = readCachedExamIndex<ExamIndexResponse>();
  if (cached) return cached;

  const fallback = await loadBundledFallback();
  return buildExamIndex(fallback);
}

export async function fetchExamBatch(batch: ExamBatchId): Promise<ExamBatchResponse> {
  const url = new URL(`${base}/api/exams`, window.location.origin);
  url.searchParams.set("batch", batch);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(url.toString(), { credentials: "include", signal: controller.signal });
    if (response.ok) {
      const data = (await response.json()) as ExamBatchResponse;
      if (Array.isArray(data?.students)) {
        saveCachedExamBatch(batch, data);
        return data;
      }
    }
  } catch {
    // Fall back to local cache or static fallback below.
  } finally {
    window.clearTimeout(timer);
  }

  const cached = readCachedExamBatch<ExamBatchResponse>(batch);
  if (cached) return cached;

  const fallback = await loadBundledFallback();
  return buildExamBatch(fallback, batch);
}

export async function triggerExamSync(): Promise<void> {
  const url = new URL(`${base}/api/sync`, window.location.origin);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15_000);
  try {
    await fetch(url.toString(), { method: "POST", credentials: "include", signal: controller.signal });
  } catch {
    // Ignore transient errors; query refetch will read current state.
  } finally {
    window.clearTimeout(timer);
  }
}

export function formatExamSyncedAgo(syncedAt?: string, nowMs = Date.now()): string {
  if (!syncedAt) return "Local schedule";
  const parsed = Date.parse(syncedAt);
  if (Number.isNaN(parsed)) return "Live sheet";
  const mins = Math.max(0, Math.round((nowMs - parsed) / 60_000));
  if (mins === 0) return "Synced just now";
  if (mins === 1) return "Synced 1 min ago";
  if (mins < 60) return `Synced ${mins} min ago`;
  const hrs = Math.round(mins / 60);
  return `Synced ${hrs} hr${hrs === 1 ? "" : "s"} ago`;
}

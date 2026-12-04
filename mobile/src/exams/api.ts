import AsyncStorage from "@react-native-async-storage/async-storage";
import type { ExamBatchId, ExamBatchResponse, ExamIndexResponse } from "@shared/exams.ts";
import { API_BASE } from "../api";

const EXAM_INDEX_KEY = "timetable-exam-index-v1";
const EXAM_BATCH_PREFIX = "timetable-exam-batch-v1:";

let indexEtag: string | null = null;
let cachedIndex: ExamIndexResponse | null = null;

const batchEtags = new Map<ExamBatchId, string>();
const cachedBatches = new Map<ExamBatchId, ExamBatchResponse>();

async function readStoredJson<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export async function readCachedExamIndex(): Promise<ExamIndexResponse | null> {
  if (cachedIndex) return cachedIndex;
  const stored = await readStoredJson<ExamIndexResponse>(EXAM_INDEX_KEY);
  if (stored && Array.isArray(stored.directory)) {
    cachedIndex = stored;
    return stored;
  }
  return null;
}

export async function readCachedExamBatch(batch: ExamBatchId): Promise<ExamBatchResponse | null> {
  const mem = cachedBatches.get(batch);
  if (mem) return mem;
  const stored = await readStoredJson<ExamBatchResponse>(`${EXAM_BATCH_PREFIX}${batch}`);
  if (stored && Array.isArray(stored.students)) {
    cachedBatches.set(batch, stored);
    return stored;
  }
  return null;
}

/** GET /api/exams. Uses ETag + AsyncStorage fallback for offline availability. */
export async function fetchExamIndex(): Promise<ExamIndexResponse> {
  const headers: Record<string, string> = {};
  if (indexEtag && cachedIndex) headers["If-None-Match"] = indexEtag;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/exams`, { headers });
  } catch {
    const saved = await readCachedExamIndex();
    if (saved) return saved;
    throw new Error("You are offline, and no exam schedule is saved yet.");
  }

  if (res.status === 304 && cachedIndex) return cachedIndex;
  if (!res.ok) {
    const saved = await readCachedExamIndex();
    if (saved) return saved;
    throw new Error(`Exam schedule is not available (${res.status}).`);
  }

  const body = (await res.json()) as ExamIndexResponse;
  const tag = res.headers.get("ETag");
  if (tag) indexEtag = tag;
  cachedIndex = body;
  void AsyncStorage.setItem(EXAM_INDEX_KEY, JSON.stringify(body)).catch(() => undefined);
  return body;
}

/** GET /api/exams?batch=<batch>. Uses ETag + AsyncStorage fallback. */
export async function fetchExamBatch(batch: ExamBatchId): Promise<ExamBatchResponse> {
  const headers: Record<string, string> = {};
  const knownEtag = batchEtags.get(batch);
  if (knownEtag && cachedBatches.has(batch)) headers["If-None-Match"] = knownEtag;

  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api/exams?batch=${encodeURIComponent(batch)}`, { headers });
  } catch {
    const saved = await readCachedExamBatch(batch);
    if (saved) return saved;
    throw new Error("You are offline, and no batch exam schedule is saved yet.");
  }

  if (res.status === 304 && cachedBatches.has(batch)) return cachedBatches.get(batch)!;
  if (!res.ok) {
    const saved = await readCachedExamBatch(batch);
    if (saved) return saved;
    throw new Error(`Batch exam schedule is not available (${res.status}).`);
  }

  const body = (await res.json()) as ExamBatchResponse;
  const tag = res.headers.get("ETag");
  if (tag) batchEtags.set(batch, tag);
  cachedBatches.set(batch, body);
  void AsyncStorage.setItem(`${EXAM_BATCH_PREFIX}${batch}`, JSON.stringify(body)).catch(() => undefined);
  return body;
}

/** POST /api/sync to trigger a live sheet re-sync, then reload index. */
export async function syncExamSchedule(): Promise<ExamIndexResponse> {
  await fetch(`${API_BASE}/api/sync`, { method: "POST" }).catch(() => undefined);
  return fetchExamIndex();
}

export function formatExamSyncedAgo(syncedAt?: string, nowMs = Date.now()): string {
  if (!syncedAt) return "Live sheet";
  const parsed = Date.parse(syncedAt);
  if (Number.isNaN(parsed)) return "Live sheet";
  const mins = Math.max(0, Math.round((nowMs - parsed) / 60_000));
  if (mins === 0) return "Synced just now";
  if (mins === 1) return "Synced 1 min ago";
  if (mins < 60) return `Synced ${mins} min ago`;
  const hrs = Math.round(mins / 60);
  return `Synced ${hrs} hr${hrs === 1 ? "" : "s"} ago`;
}

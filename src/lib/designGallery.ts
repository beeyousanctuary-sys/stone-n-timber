import type { Estimate, Lead } from './pricing';

/** Designs a client can flip between on one day. This matches the daily per-email cap. */
export const DESIGNS_PER_DAY = 3;

export interface DesignEntry {
  id: string;
  createdAt: number;
  image: string;
  estimate: Estimate;
  /** Everything needed to send this design for a bid, taken when it was made. */
  snapshot: Lead;
}

export function isToday(timestamp: number, now: number = Date.now()): boolean {
  return new Date(timestamp).toDateString() === new Date(now).toDateString();
}

const DATABASE_NAME = 'stone_timber_designs_db';
const STORE_NAME = 'designs';
const TOTAL_KEY = 'stone_timber_design_totals';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadTodaysDesigns(): Promise<DesignEntry[]> {
  try {
    const database = await openDatabase();
    return await new Promise((resolve, reject) => {
      const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get('today');
      request.onsuccess = () => {
        const rows = Array.isArray(request.result) ? request.result as DesignEntry[] : [];
        resolve(rows.filter((row) => isToday(row.createdAt)).slice(-DESIGNS_PER_DAY));
      };
      request.onerror = () => reject(request.error);
    });
  } catch {
    return [];
  }
}

export async function saveTodaysDesigns(designs: DesignEntry[]): Promise<void> {
  try {
    const database = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(designs, 'today');
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } catch {
    // The gallery still works for this visit if storage is unavailable.
  }
}

function emailKey(email: string): string {
  return email.trim().toLowerCase();
}

function readTotals(): Record<string, number> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(TOTAL_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed as Record<string, number> : {};
  } catch {
    return {};
  }
}

export function designTotalFor(email: string): number {
  return readTotals()[emailKey(email)] ?? 0;
}

/** Counts every design made for this email on this device. It only drives a friendly nudge. */
export function bumpDesignTotal(email: string): number {
  const totals = readTotals();
  const key = emailKey(email);
  totals[key] = (totals[key] ?? 0) + 1;
  try {
    localStorage.setItem(TOTAL_KEY, JSON.stringify(totals));
  } catch {
    // A full store only means the nudge may show a little later.
  }
  return totals[key];
}

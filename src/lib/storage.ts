import type { Lead } from './pricing';

const STORAGE_KEY = 'stone_timber_leads';
const DATABASE_NAME = 'stone_timber_leads_db';
const STORE_NAME = 'leads';

function readLocalLeads(): Lead[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as Lead[] : [];
  } catch {
    return [];
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readDatabaseLeads(): Promise<Lead[]> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const request = database.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).get('all');
    request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result as Lead[] : []);
    request.onerror = () => reject(request.error);
  });
}

async function writeDatabaseLeads(leads: Lead[]): Promise<void> {
  const database = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(leads, 'all');
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function loadLeads(): Promise<Lead[]> {
  try {
    const storedLeads = await readDatabaseLeads();
    if (storedLeads.length > 0) return storedLeads;
    const legacyLeads = readLocalLeads();
    if (legacyLeads.length > 0) await writeDatabaseLeads(legacyLeads);
    return legacyLeads;
  } catch {
    return readLocalLeads();
  }
}

export async function saveLeads(leads: Lead[]): Promise<void> {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(leads));
  } catch {
    // IndexedDB remains available when image-heavy leads exceed localStorage capacity.
  }
  await writeDatabaseLeads(leads);
}

export async function addLead(lead: Lead): Promise<Lead[]> {
  const leads = await loadLeads();
  const updated = [lead, ...leads];
  await saveLeads(updated);
  return updated;
}

export async function updateLeadInStorage(updatedLead: Lead): Promise<Lead[]> {
  const leads = await loadLeads();
  const updated = leads.map((lead) => (lead.id === updatedLead.id ? updatedLead : lead));
  await saveLeads(updated);
  return updated;
}

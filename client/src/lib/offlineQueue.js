import { openDB } from 'idb';

const DB_NAME = 'adaptcall_db';
const STORE = 'offline_queue';
const VERSION = 1;

let dbPromise = null;

const getDB = () => {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'i' });
        }
      },
    });
  }
  return dbPromise;
};

export const queueMessage = async (packet) => {
  try {
    const db = await getDB();
    await db.put(STORE, { ...packet, queuedAt: Date.now() });
    console.log('📥 Queued offline:', packet.i);
  } catch (err) {
    console.error('Queue error:', err);
  }
};

export const getQueued = async () => {
  try {
    const db = await getDB();
    const all = await db.getAll(STORE);
    return all.sort((a, b) => (a.queuedAt || 0) - (b.queuedAt || 0));
  } catch (err) {
    console.error('Get queue error:', err);
    return [];
  }
};

export const removeFromQueue = async (id) => {
  try {
    const db = await getDB();
    await db.delete(STORE, id);
  } catch (err) {
    console.error('Remove queue error:', err);
  }
};

export const getQueueCount = async () => {
  try {
    const db = await getDB();
    return db.count(STORE);
  } catch {
    return 0;
  }
};

export const clearQueue = async () => {
  try {
    const db = await getDB();
    await db.clear(STORE);
  } catch (err) {
    console.error('Clear queue error:', err);
  }
};

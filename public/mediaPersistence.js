/**
 * Lightweight IndexedDB persistence for user-selected audio files so
 * loaded tracks survive page reloads and source toggles.
 */

const DB_NAME = 'oscilloscope_art_media_v1';
const STORE_NAME = 'media_blobs';
const AUDIO_KEY = 'active_audio_file';

function openMediaDb() {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePersistedMedia(key, file) {
  if (!key || !file) return false;
  const db = await openMediaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({
        blob: file,
        name: file.name || 'Saved Media',
        type: file.type || 'application/octet-stream',
        savedAt: Date.now()
      }, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadPersistedMedia(key) {
  if (!key) return null;
  const db = await openMediaDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        const val = req.result;
        db.close();
        if (!val?.blob) {
          resolve(null);
          return;
        }
        let fileObj = val.blob;
        if (typeof File !== 'undefined' && !(val.blob instanceof File)) {
          try {
            fileObj = new File([val.blob], val.name || 'Saved Media', {
              type: val.type || val.blob.type || 'application/octet-stream'
            });
          } catch {
            fileObj = val.blob;
            fileObj.name = val.name || 'Saved Media';
          }
        }
        resolve({
          file: fileObj,
          name: val.name || fileObj.name || 'Saved Media'
        });
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearPersistedMedia(key) {
  if (!key) return false;
  const db = await openMediaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function savePersistedAudioFile(file) {
  return savePersistedMedia(AUDIO_KEY, file);
}

export async function loadPersistedAudioFile() {
  return loadPersistedMedia(AUDIO_KEY);
}

export async function clearPersistedAudioFile() {
  return clearPersistedMedia(AUDIO_KEY);
}

const LIB_3D_INDEX_KEY = '__library_3d_index__';

async function readDbValue(key) {
  const db = await openMediaDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => { db.close(); resolve(req.result ?? null); };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function writeDbValue(key, val) {
  const db = await openMediaDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(val, key);
      tx.oncomplete = () => { db.close(); resolve(true); };
      tx.onerror = () => { db.close(); resolve(false); };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function listLibrary3dModels() {
  const raw = await readDbValue(LIB_3D_INDEX_KEY);
  return Array.isArray(raw) ? raw : [];
}

export async function saveLibrary3dModel({ file, name, kind = 'glb', vertCount = 0, edgeCount = 0, clipCount = 0 } = {}) {
  if (!file || !name) return null;
  const items = await listLibrary3dModels();
  const byteSize = Number(file.size || 0);
  const existing = items.find((m) => m.name.toLowerCase() === name.toLowerCase() && Number(m.size || 0) === byteSize);
  const id = existing ? existing.id : `lib_3d_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const ok = await savePersistedMedia(id, file);
  if (!ok) return null;

  const meta = {
    id,
    name,
    kind,
    size: byteSize,
    vertCount,
    edgeCount,
    clipCount,
    addedAt: Date.now()
  };
  const next = [meta, ...items.filter((m) => m.id !== id)];
  await writeDbValue(LIB_3D_INDEX_KEY, next);
  return meta;
}

export async function loadLibrary3dModel(id) {
  return loadPersistedMedia(id);
}

export async function deleteLibrary3dModel(id) {
  if (!id) return false;
  const items = await listLibrary3dModels();
  const next = items.filter((m) => m.id !== id);
  await clearPersistedMedia(id);
  return writeDbValue(LIB_3D_INDEX_KEY, next);
}

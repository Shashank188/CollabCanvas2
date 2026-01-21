import { openDB } from 'idb';

const DB_NAME = 'CollabCanvasDB';
const DB_VERSION = 1;

let dbPromise = null;

export async function getDb() {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        // Store for shapes
        if (!db.objectStoreNames.contains('shapes')) {
          const shapesStore = db.createObjectStore('shapes', { keyPath: 'id' });
          shapesStore.createIndex('canvasId', 'canvasId', { unique: false });
        }

        // Store for pending changes (offline queue)
        if (!db.objectStoreNames.contains('pendingChanges')) {
          const pendingStore = db.createObjectStore('pendingChanges', { 
            keyPath: 'id', 
            autoIncrement: true 
          });
          pendingStore.createIndex('canvasId', 'canvasId', { unique: false });
          pendingStore.createIndex('timestamp', 'timestamp', { unique: false });
        }

        // Store for canvas metadata
        if (!db.objectStoreNames.contains('canvasMeta')) {
          db.createObjectStore('canvasMeta', { keyPath: 'canvasId' });
        }
      }
    });
  }
  return dbPromise;
}

// Shape operations
export async function saveShape(shape) {
  const db = await getDb();
  await db.put('shapes', shape);
}

export async function saveShapes(shapes) {
  const db = await getDb();
  const tx = db.transaction('shapes', 'readwrite');
  await Promise.all([
    ...shapes.map(shape => tx.store.put(shape)),
    tx.done
  ]);
}

export async function getShape(id) {
  const db = await getDb();
  return db.get('shapes', id);
}

export async function getShapesByCanvas(canvasId) {
  const db = await getDb();
  return db.getAllFromIndex('shapes', 'canvasId', canvasId);
}

export async function deleteShape(id) {
  const db = await getDb();
  await db.delete('shapes', id);
}

export async function clearShapes(canvasId) {
  const db = await getDb();
  const shapes = await getShapesByCanvas(canvasId);
  const tx = db.transaction('shapes', 'readwrite');
  await Promise.all([
    ...shapes.map(shape => tx.store.delete(shape.id)),
    tx.done
  ]);
}

// Pending changes operations
export async function addPendingChange(change) {
  const db = await getDb();
  const id = await db.add('pendingChanges', {
    ...change,
    timestamp: Date.now()
  });
  return id;
}

export async function getPendingChanges(canvasId) {
  const db = await getDb();
  const changes = await db.getAllFromIndex('pendingChanges', 'canvasId', canvasId);
  return changes.sort((a, b) => a.timestamp - b.timestamp);
}

export async function clearPendingChanges(canvasId) {
  const db = await getDb();
  const changes = await getPendingChanges(canvasId);
  const tx = db.transaction('pendingChanges', 'readwrite');
  await Promise.all([
    ...changes.map(change => tx.store.delete(change.id)),
    tx.done
  ]);
}

export async function removePendingChange(id) {
  const db = await getDb();
  await db.delete('pendingChanges', id);
}

// Canvas metadata operations
export async function saveCanvasMeta(canvasId, meta) {
  const db = await getDb();
  await db.put('canvasMeta', { canvasId, ...meta });
}

export async function getCanvasMeta(canvasId) {
  const db = await getDb();
  return db.get('canvasMeta', canvasId);
}

// Utility to check if there are pending changes
export async function hasPendingChanges(canvasId) {
  const changes = await getPendingChanges(canvasId);
  return changes.length > 0;
}

// Export all pending changes for sync
export async function exportPendingChangesForSync(canvasId) {
  const changes = await getPendingChanges(canvasId);
  return changes.map(change => ({
    type: change.type,
    data: change.data,
    clientTimestamp: new Date(change.timestamp).toISOString()
  }));
}

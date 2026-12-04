// IndexedDB storage. Everything lives on the device; there is no server.
//   cards   — one record per problem (keyPath: id)
//   reviews — one record per grading (autoIncrement id), indexed by cardId and at

const DB_NAME = 'pattern-deck';
const DB_VERSION = 1;

let dbPromise;

function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('cards')) {
          db.createObjectStore('cards', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('reviews')) {
          const reviews = db.createObjectStore('reviews', { keyPath: 'id', autoIncrement: true });
          reviews.createIndex('cardId', 'cardId');
          reviews.createIndex('at', 'at');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Database is open in another tab. Close it and reload.'));
    });
  }
  return dbPromise;
}

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));
  });
}

export async function getAllCards() {
  const db = await openDb();
  return request(db.transaction('cards').objectStore('cards').getAll());
}

export async function getCard(id) {
  const db = await openDb();
  return request(db.transaction('cards').objectStore('cards').get(id));
}

export async function putCard(card) {
  const db = await openDb();
  const tx = db.transaction('cards', 'readwrite');
  tx.objectStore('cards').put(card);
  return done(tx);
}

export async function deleteCard(id) {
  const db = await openDb();
  const tx = db.transaction(['cards', 'reviews'], 'readwrite');
  tx.objectStore('cards').delete(id);
  const cursorReq = tx.objectStore('reviews').index('cardId').openCursor(IDBKeyRange.only(id));
  cursorReq.onsuccess = () => {
    const cursor = cursorReq.result;
    if (cursor) {
      cursor.delete();
      cursor.continue();
    }
  };
  return done(tx);
}

export async function getAllReviews() {
  const db = await openDb();
  return request(db.transaction('reviews').objectStore('reviews').getAll());
}

/** Save the card's new schedule and its review record atomically. */
export async function saveReview(card, review) {
  const db = await openDb();
  const tx = db.transaction(['cards', 'reviews'], 'readwrite');
  tx.objectStore('cards').put(card);
  tx.objectStore('reviews').add(review);
  return done(tx);
}

export async function bulkPut(cards, reviews = []) {
  const db = await openDb();
  const tx = db.transaction(['cards', 'reviews'], 'readwrite');
  const cardStore = tx.objectStore('cards');
  const reviewStore = tx.objectStore('reviews');
  for (const c of cards) cardStore.put(c);
  for (const r of reviews) reviewStore.add(r);
  return done(tx);
}

export async function clearAll() {
  const db = await openDb();
  const tx = db.transaction(['cards', 'reviews'], 'readwrite');
  tx.objectStore('cards').clear();
  tx.objectStore('reviews').clear();
  return done(tx);
}

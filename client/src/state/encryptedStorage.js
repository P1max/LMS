let keyPromise;

function openKeyStore() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('lms-local-keys', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('keys');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Хранилище ключей недоступно'));
  });
}

async function loadOrCreateKey() {
  const candidate = await crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
  const database = await openKeyStore();
  try {
    // A read/write transaction serializes key creation across tabs.
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction('keys', 'readwrite');
      const store = transaction.objectStore('keys');
      const request = store.get('state');
      let key;
      request.onsuccess = () => {
        key = request.result ?? candidate;
        if (!request.result) store.add(key, 'state');
      };
      transaction.oncomplete = () => resolve(key);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
}

function getKey() {
  keyPromise ??= loadOrCreateKey().catch((error) => {
    keyPromise = undefined;
    throw error;
  });
  return keyPromise;
}

const encode64 = (bytes) => btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
const decode64 = (value) => Uint8Array.from(atob(value), (character) => character.charCodeAt(0));

function algorithm(storageKey, iv) {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(storageKey) };
}

export async function readStoredState(storageKey, allowLegacy = false) {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored === null) return null;
  if (stored?.version !== 1) return allowLegacy && stored?.version === undefined ? stored : null;

  const plaintext = await crypto.subtle.decrypt(
    algorithm(storageKey, decode64(stored.iv)), await getKey(), decode64(stored.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(plaintext));
}

export async function writeStoredState(storageKey, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(algorithm(storageKey, iv), await getKey(), plaintext);
  localStorage.setItem(storageKey, JSON.stringify({
    version: 1, iv: encode64(iv), ciphertext: encode64(new Uint8Array(ciphertext)),
  }));
}

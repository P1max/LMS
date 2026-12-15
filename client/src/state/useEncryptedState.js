import { useEffect, useRef, useState } from 'react';
import { readStoredState, writeStoredState } from './encryptedStorage.js';

export function useEncryptedState(key, value, restore, allowLegacy = false) {
  const [ready, setReady] = useState(false);
  const writes = useRef(Promise.resolve());

  useEffect(() => {
    let mounted = true;
    readStoredState(key, allowLegacy)
      .catch(() => null)
      .then((saved) => {
        if (!mounted) return;
        if (saved !== null) restore(saved);
        setReady(true);
      });
    return () => { mounted = false; };
  }, [key, restore, allowLegacy]);

  useEffect(() => {
    if (!ready) return;
    // Encryption is asynchronous. Preserve the order of snapshots.
    writes.current = writes.current
      .then(() => writeStoredState(key, value))
      .catch(() => { /* State remains usable in memory. */ });
  }, [key, ready, value]);

  return ready;
}

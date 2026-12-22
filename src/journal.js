// Store only catalogue keys. Private browsing can fall back to memory.
const storageKey = 'exoscape.visits.v1';
export function createJournal(storage) {
  let keys = new Set();
  try {
    const data = JSON.parse(storage.getItem(storageKey));
    if (Array.isArray(data)) keys = new Set(data.filter((key) => typeof key === 'string'));
  } catch {}
  return {
    mark(key) {
      if (keys.has(key)) return;
      keys.add(key);
      try {
        storage.setItem(storageKey, JSON.stringify([...keys]));
      } catch {}
    },
    has: (key) => keys.has(key),
    count: (prefix) => [...keys].filter((key) => key.startsWith(prefix)).length,
  };
}

let storage;
try {
  storage = globalThis.window?.localStorage;
} catch {}
export const journal = createJournal(storage);

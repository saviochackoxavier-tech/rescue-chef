export const DAY_MS = 24 * 60 * 60 * 1000;
const PREFIX = 'rc:v1:'; // purging only ever touches this prefix

const defaultStorage = () => { try { return globalThis.localStorage; } catch { return null; } };

export function createCache({ storage = defaultStorage(), now = Date.now, ttl = DAY_MS } = {}) {
  const memory = new Map(); // fallback: private mode, quota, blocked storage

  const read = key => {
    if (memory.has(key)) return memory.get(key);
    try { return JSON.parse(storage.getItem(PREFIX + key)); } catch { return null; }
  };

  const purge = () => {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i));
    keys.filter(k => k?.startsWith(PREFIX)).forEach(k => storage.removeItem(k));
  };

  return {
    get(key, { allowStale = false } = {}) {
      const entry = read(key);
      if (!entry || typeof entry.t !== 'number') return undefined;
      return allowStale || now() - entry.t <= ttl ? entry.v : undefined;
    },
    set(key, value) {
      const entry = { t: now(), v: value };
      const save = () => storage.setItem(PREFIX + key, JSON.stringify(entry));
      try { save(); memory.delete(key); }
      catch {
        try { purge(); save(); memory.delete(key); }
        catch { memory.set(key, entry); }
      }
    },
  };
}

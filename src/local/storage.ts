export interface KeyValueStorage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
  multiRemove?(keys: string[]): Promise<void>;
}

/**
 * In-memory KeyValueStorage implementation for deterministic unit tests
 * and simulated crash/restart scenarios.
 */
export class MemoryStorage implements KeyValueStorage {
  private readonly map = new Map<string, string>();

  constructor(initial?: Record<string, string>) {
    if (initial) {
      for (const [k, v] of Object.entries(initial)) {
        this.map.set(k, v);
      }
    }
  }

  async getItem(key: string): Promise<string | null> {
    return this.map.has(key) ? (this.map.get(key) ?? null) : null;
  }

  async setItem(key: string, value: string): Promise<void> {
    this.map.set(key, value);
  }

  async removeItem(key: string): Promise<void> {
    this.map.delete(key);
  }

  async multiRemove(keys: string[]): Promise<void> {
    for (const key of keys) {
      this.map.delete(key);
    }
  }

  snapshot(): Record<string, string> {
    return Object.fromEntries(this.map.entries());
  }
}

/**
 * Lazily binds `@react-native-async-storage/async-storage` so importing
 * `src/local/*` in Node unit tests does not load React Native native modules.
 */
export function createAsyncStorageAdapter(): KeyValueStorage {
  let cached: KeyValueStorage | null = null;

  async function resolveStorage(): Promise<KeyValueStorage> {
    if (cached) return cached;
    const mod = await import('@react-native-async-storage/async-storage');
    cached = mod.default as unknown as KeyValueStorage;
    return cached;
  }

  return {
    async getItem(key: string) {
      const storage = await resolveStorage();
      return storage.getItem(key);
    },
    async setItem(key: string, value: string) {
      const storage = await resolveStorage();
      return storage.setItem(key, value);
    },
    async removeItem(key: string) {
      const storage = await resolveStorage();
      return storage.removeItem(key);
    },
    async multiRemove(keys: string[]) {
      const storage = await resolveStorage();
      if (storage.multiRemove) {
        return storage.multiRemove(keys);
      }
      await Promise.all(keys.map((k) => storage.removeItem(k)));
    },
  };
}

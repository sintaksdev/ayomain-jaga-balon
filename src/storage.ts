interface StorageValues {
  locale: 'en' | 'id';
}

const memory: Partial<StorageValues> = {};

export function readStorage<K extends keyof StorageValues>(key: K): string | null {
  if (memory[key] !== undefined) return memory[key];
  try {
    return globalThis.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeStorage<K extends keyof StorageValues>(key: K, value: StorageValues[K]): void {
  memory[key] = value;
  try {
    globalThis.localStorage.setItem(key, value);
  } catch {
    return;
  }
}

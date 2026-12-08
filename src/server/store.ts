import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { createInitialStoreState } from "./seed-data";
import { logEvent } from "./logger";
import type { StoreState } from "./types";

const globalForStore = globalThis as unknown as {
  __tripSphereState?: StoreState;
  __tripSphereMutex?: Promise<void>;
  __tripSpherePool?: Pool;
};

function resolveDataFilePath(): string {
  // Serverless environments (Netlify / AWS Lambda) have read-only project dirs; use /tmp there
  if (process.env.NETLIFY || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.VERCEL) {
    return "/tmp/tripsphere-db.json";
  }
  if (process.env.TRIPSPHERE_DATA_FILE) {
    return process.env.TRIPSPHERE_DATA_FILE;
  }
  return path.join(process.cwd(), ".data", "tripsphere-db.json");
}

export function getPgPool(): Pool | null {
  if (!process.env.DATABASE_URL) return null;
  if (!globalForStore.__tripSpherePool) {
    globalForStore.__tripSpherePool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  return globalForStore.__tripSpherePool;
}

export function getStorageMode(): "postgresql" | "embedded-transactional" {
  return process.env.DATABASE_URL ? "postgresql" : "embedded-transactional";
}

function loadOrInitState(): StoreState {
  if (globalForStore.__tripSphereState) {
    return globalForStore.__tripSphereState;
  }

  const filePath = resolveDataFilePath();
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, "utf8");
      const parsed = JSON.parse(raw) as StoreState;
      if (parsed && Array.isArray(parsed.properties) && parsed.properties.length > 0) {
        globalForStore.__tripSphereState = parsed;
        return parsed;
      }
    }
  } catch (err) {
    logEvent("warn", "Failed reading persisted state, initializing fresh seed", {
      reason: err instanceof Error ? err.message : "unknown",
    });
  }

  const initial = createInitialStoreState();
  globalForStore.__tripSphereState = initial;
  persistState(initial);
  return initial;
}

function persistState(state: StoreState) {
  const filePath = resolveDataFilePath();
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmp, filePath);
  } catch {
    // Non-fatal in read-only edge cases; state remains in warm process memory
  }
}

export function resetStoreForTests(): StoreState {
  const fresh = createInitialStoreState();
  globalForStore.__tripSphereState = fresh;
  persistState(fresh);
  return fresh;
}

/**
 * Serializes mutating operations behind an async transaction mutex.
 * Prevents race conditions and double-bookings on overlapping dates,
 * mirroring PostgreSQL `BEGIN ... SELECT FOR UPDATE ... COMMIT` semantics.
 */
export async function withStoreTransaction<T>(fn: (state: StoreState) => Promise<T> | T): Promise<T> {
  const previous = globalForStore.__tripSphereMutex ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  globalForStore.__tripSphereMutex = previous.then(() => current);

  await previous;
  try {
    const state = loadOrInitState();
    // Deep snapshot rollback boundary on thrown errors
    const snapshot = structuredClone(state);
    try {
      const result = await fn(state);
      persistState(state);
      return result;
    } catch (err) {
      globalForStore.__tripSphereState = snapshot;
      throw err;
    }
  } finally {
    release();
  }
}

export async function readStore<T>(fn: (state: StoreState) => T): Promise<T> {
  const state = loadOrInitState();
  return fn(state);
}

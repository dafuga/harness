export async function executeLoadRestoreWorkspace(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function malformed(message: string): Error {
    const err = new Error(message) as Error & { code: string };
    err.code = "MALFORMED_REQUEST";
    return err;
  }
  function clone(v: unknown): unknown {
    if (Array.isArray(v)) {
      return v.map((item) => clone(item));
    }
    if (v !== null && typeof v === "object") {
      if (v instanceof Date) {
        return new Date(v.getTime());
      }
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(v as Record<string, unknown>)) {
        out[key] = clone((v as Record<string, unknown>)[key]);
      }
      return out;
    }
    return v;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw malformed("restoreWorkspace is required");
  }
  if (!("restoreWorkspace" in input) || input.restoreWorkspace === undefined || input.restoreWorkspace === null) {
    throw malformed("restoreWorkspace is required");
  }
  const raw: unknown = input.restoreWorkspace;
  let restored: unknown;
  try {
    if (typeof raw === "function") {
      restored = await (raw as (...args: unknown[]) => unknown)();
    } else {
      restored = raw;
    }
  } catch {
    throw malformed("restoreWorkspace could not be loaded");
  }
  if (restored === undefined || restored === null) {
    throw malformed("restoreWorkspace returned no workspace data");
  }
  if (typeof restored === "string") {
    const trimmed = restored.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        restored = JSON.parse(trimmed) as unknown;
      } catch {
        throw malformed("restoreWorkspace contains malformed workspace data");
      }
    } else if (trimmed.length === 0) {
      throw malformed("restoreWorkspace contains empty workspace data");
    }
  }
  return { restoredWorkspace: clone(restored) };
}

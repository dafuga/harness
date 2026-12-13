function malformedRequest(message: string): Error {
  const error = new Error(message) as Error & { code: string };
  error.code = "MALFORMED_REQUEST";
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cloneRecord(value: Record<string, unknown>): Record<string, unknown> {
  try {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  } catch {
    throw malformedRequest("workspace-state is not serializable");
  }
}

export async function executeLoadRestoreWorkspace(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw malformedRequest("input must be an object");
  }
  const raw = input["workspace-state"];
  if (raw === undefined || raw === null) {
    throw malformedRequest("workspace-state is required");
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed === "") {
      throw malformedRequest("workspace-state must not be empty");
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed) as unknown;
    } catch {
      throw malformedRequest("workspace-state string is not valid JSON");
    }
    if (!isRecord(parsed)) {
      throw malformedRequest("workspace-state must decode to an object");
    }
    return { "restored-workspace": cloneRecord(parsed) };
  }
  if (!isRecord(raw)) {
    throw malformedRequest("workspace-state must be an object");
  }
  return { "restored-workspace": cloneRecord(raw) };
}

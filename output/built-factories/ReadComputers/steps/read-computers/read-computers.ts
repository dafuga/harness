function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function ownerIdOf(value: unknown): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      fail("MALFORMED_REQUEST", "owner must be a non-empty string");
    }
    return trimmed;
  }
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    const candidates: unknown[] = [record.id, record.ownerId, record.email, record.name];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }
    fail("MALFORMED_REQUEST", "owner must identify the signed-in owner");
  }
  return fail("MALFORMED_REQUEST", "owner is required");
}

function computerOwnerId(value: unknown): string | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const record = value as Record<string, unknown>;
  const ownerValue: unknown = record.owner !== undefined ? record.owner : record.ownerId;
  if (typeof ownerValue === "string" && ownerValue.trim().length > 0) {
    return ownerValue.trim();
  }
  if (ownerValue !== null && typeof ownerValue === "object" && !Array.isArray(ownerValue)) {
    const ownerRecord = ownerValue as Record<string, unknown>;
    const candidates: unknown[] = [ownerRecord.id, ownerRecord.ownerId, ownerRecord.email, ownerRecord.name];
    for (const candidate of candidates) {
      if (typeof candidate === "string" && candidate.trim().length > 0) {
        return candidate.trim();
      }
    }
  }
  return null;
}

export async function executeReadComputers(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "input must be an object");
  }
  const ownerId: string = ownerIdOf(input.owner);
  let computers: unknown[] = [];
  const supplied: unknown = input.computers;
  if (supplied !== undefined) {
    if (!Array.isArray(supplied)) {
      fail("MALFORMED_REQUEST", "computers must be an array when supplied");
    }
    computers = supplied.filter((item: unknown): boolean => {
      const itemOwner: string | null = computerOwnerId(item);
      return itemOwner === null || itemOwner === ownerId;
    });
  }
  const result: Record<string, unknown> = { computers };
  return result;
}

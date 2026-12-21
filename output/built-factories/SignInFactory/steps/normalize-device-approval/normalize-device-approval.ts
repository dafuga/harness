export async function executeNormalizeDeviceApproval(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  for (const key of ["request", "code", "blocked"]) {
    if (!(key in input)) {
      const error = new Error(`Missing required input: ${key}`) as Error & { code: string };
      error.code = "UNAVAILABLE";
      throw error;
    }
  }

  const request = input.request;
  const blocked = input.blocked;
  const rawCode = input.code;
  const pending = request !== null && typeof request === "object" &&
    ((request as Record<string, unknown>).status === "pending" ||
     (request as Record<string, unknown>).state === "pending");

  if (blocked === true || !pending || typeof rawCode !== "string") {
    return { approvalCode: null };
  }

  const normalized = rawCode.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (normalized.length !== 8) return { approvalCode: null };
  return { approvalCode: `${normalized.slice(0, 4)}-${normalized.slice(4)}` };
}
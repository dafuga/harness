export async function executeProjectRequests(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "requests")) {
    throw new Error("Missing required input: requests");
  }

  const requests = input.requests;
  if (!Array.isArray(requests)) {
    return { requestsToShow: [] };
  }

  const now = Date.now();
  const requestsToShow = requests.filter((row) => {
    if (row === null || typeof row !== "object" || Array.isArray(row)) return false;
    const record = row as Record<string, unknown>;
    if (typeof record.id !== "string" || typeof record.lane !== "string" || typeof record.description !== "string") return false;
    if (record.approved === true) return true;
    const pairUntil = record.pairUntil;
    if (typeof pairUntil === "number") return Number.isFinite(pairUntil) && pairUntil > now;
    if (typeof pairUntil === "string") {
      const timestamp = Date.parse(pairUntil);
      return Number.isFinite(timestamp) && timestamp > now;
    }
    return false;
  });

  return { requestsToShow };
}
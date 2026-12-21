export async function executeReadMapAndTickets(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const request = input.validatedRequest as Record<string, unknown> | undefined;
  if (!request) fail("INVALID_REQUEST");
  if (request.operation !== "read" || request.resource !== "project-summary") fail("INVALID_REQUEST");

  if (!("githubIssuesReceipt" in input)) fail("MISSING_HOST_RECEIPT");
  const receipt = input.githubIssuesReceipt as Record<string, unknown> | null;
  if (!receipt || typeof receipt !== "object") fail("MISSING_HOST_RECEIPT");

  const available = receipt.available !== false && receipt.success !== false && !receipt.error;
  if (available) {
    const map = receipt.map ?? receipt.data?.map ?? receipt.projectSummary ?? null;
    const tickets = receipt.tickets ?? receipt.data?.tickets ?? [];
    const assignees = receipt.assignees ?? receipt.data?.assignees ?? [];
    const lastCopy = receipt.lastCopy ?? receipt.data?.lastCopy ?? null;
    if (!map || !Array.isArray(tickets) || !Array.isArray(assignees)) fail("NO_AVAILABLE_TICKET");
    return { map, tickets, assignees, lastCopy };
  }

  const cached = receipt.lastCopy ?? receipt.cachedCopy ?? receipt.data?.lastCopy;
  if (!cached) fail("NO_LAST_COPY");
  const map = cached.map ?? cached.projectSummary ?? cached;
  const tickets = cached.tickets ?? [];
  const assignees = cached.assignees ?? [];
  const lastCopy = cached.savedAt ?? cached.updatedAt ?? cached.time ?? cached;
  return { map, tickets, assignees, lastCopy };
}
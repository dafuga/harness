export async function executeClaimTicket(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => { const error = new Error(code) as Error & { code: string }; error.code = code; throw error; };
  const request = input.validatedRequest;
  if (!request || typeof request !== "object" || Array.isArray(request)) fail("INVALID_REQUEST");
  const operation = (request as Record<string, unknown>).operation;
  const resource = (request as Record<string, unknown>).resource;
  if (operation === "read") return { claimedTicket: null, assignees: {} };
  if (operation !== "claim" || resource !== "ticket") fail("SCOPE_DENIED");
  if (!Array.isArray(input.tickets)) fail("INVALID_REQUEST");
  const receipt = input.claimReceipt;
  if (!receipt || typeof receipt !== "object" || Array.isArray(receipt)) fail("MISSING_HOST_RECEIPT");
  const r = receipt as Record<string, unknown>;
  if (r.authorized !== true || typeof r.ticketId !== "string" || typeof r.agent !== "string") fail("MISSING_HOST_RECEIPT");
  const tickets = input.tickets as Array<Record<string, unknown>>;
  const ticket = tickets.find(t => t && t.id === r.ticketId && t.state === "open");
  if (!ticket) fail("NO_AVAILABLE_TICKET");
  const assignees: Record<string, string> = {};
  assignees[r.ticketId] = r.agent;
  return { claimedTicket: ticket, assignees };
}
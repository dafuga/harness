type Intent = { method: string; path: string; body?: Record<string, unknown> };

function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

function present(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false;
}

function hostReceipt(plans: object): Record<string, unknown> {
  const receipt = (plans as Record<string, unknown>).planDocumentReceipt as Record<string, unknown> | undefined;
  if (!receipt || receipt.method !== "GET" || receipt.path !== "/api/hub-home/doc" || receipt.status !== 200) fail("MISSING_HOST_RECEIPT");
  return receipt;
}

function answerIntents(answer: unknown, claimed: unknown): Intent[] {
  if (!claimed || typeof claimed !== "object") fail("NO_AVAILABLE_TICKET");
  const ticket = claimed as Record<string, unknown>;
  if (ticket.id === undefined || ticket.id === null) fail("NO_AVAILABLE_TICKET");
  return [
    { method: "POST", path: `/api/maps/[task]/tickets/${String(ticket.id)}/answer`, body: { answer } },
    { method: "POST", path: "/github/tickets/answer", body: { ticketId: ticket.id, answer } },
    { method: "POST", path: "/github/tickets/close", body: { ticketId: ticket.id } }
  ];
}

export async function executeApproveOrAnswer(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input.validatedRequest;
  const plans = input.plans;
  if (!request || typeof request !== "object") fail("INVALID_REQUEST");
  if (!plans || typeof plans !== "object") fail("MISSING_HOST_RECEIPT");
  const req = request as Record<string, unknown>;
  if (!["approve", "answer", "read"].includes(String(req.operation))) fail("INVALID_REQUEST");
  const receipt = hostReceipt(plans);

  const typedIntents: Intent[] = [];
  const approve = input.approve;
  if (present(approve)) typedIntents.push({ method: "POST", path: "/api/maps/[task]/approve", body: { approve } });
  if (present(input.answer)) typedIntents.push(...answerIntents(input.answer, input.claimedTicket));
  if (req.operation === "read") {
    const body = receipt.body as Record<string, unknown> | undefined;
    typedIntents.push({ method: "POST", path: "/api/hub-home/doc", body: { plans: body?.plans ?? [] } });
  }
  return { typedIntents };
}

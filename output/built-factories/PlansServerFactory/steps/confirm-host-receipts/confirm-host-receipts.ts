export async function executeConfirmHostReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const error = (code: string): Error => Object.assign(new Error(code), { code });
  const validatedRequest = input.validatedRequest;
  const typedIntents = input.typedIntents;
  const writeReceipt = input.writeReceipt;

  if (validatedRequest === undefined || typedIntents === undefined || writeReceipt === undefined) {
    throw error("MISSING_HOST_RECEIPT");
  }

  const request = validatedRequest !== null && typeof validatedRequest === "object"
    ? validatedRequest as Record<string, unknown>
    : undefined;
  const receipt = writeReceipt !== null && typeof writeReceipt === "object"
    ? writeReceipt as Record<string, unknown>
    : undefined;
  if (!request || !receipt || request.correlationId === undefined || receipt.correlationId !== request.correlationId || receipt.trusted !== true) {
    throw error("MISSING_HOST_RECEIPT");
  }
  if (!Array.isArray(typedIntents)) throw error("MISSING_HOST_RECEIPT");

  const outputs: Record<string, unknown> = { plans: [], map: null, tickets: [], assignees: [] };
  for (const intent of typedIntents) {
    if (intent === null || typeof intent !== "object") continue;
    const body = (intent as Record<string, unknown>).body;
    if (body === null || typeof body !== "object") continue;
    for (const key of ["plans", "map", "tickets", "assignees"] as const) {
      const value = (body as Record<string, unknown>)[key];
      if (value !== undefined) outputs[key] = value;
    }
  }
  return outputs;
}
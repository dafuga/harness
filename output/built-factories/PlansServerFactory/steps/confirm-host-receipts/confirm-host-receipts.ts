const outputKeys = ["plans", "map", "tickets", "assignees"] as const;

function error(code: string): Error {
  return Object.assign(new Error(code), { code });
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

function trustedReceipt(request: Record<string, unknown> | undefined, receipt: Record<string, unknown> | undefined): boolean {
  if (!request || !receipt || request.correlationId === undefined) return false;
  return receipt.correlationId === request.correlationId && receipt.trusted === true;
}

function collect(outputs: Record<string, unknown>, intent: unknown): void {
  const body = asRecord(asRecord(intent)?.body);
  if (!body) return;
  for (const key of outputKeys) {
    if (body[key] !== undefined) outputs[key] = body[key];
  }
}

export async function executeConfirmHostReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { validatedRequest, typedIntents, writeReceipt } = input;
  if (validatedRequest === undefined || typedIntents === undefined || writeReceipt === undefined) {
    throw error("MISSING_HOST_RECEIPT");
  }
  if (!trustedReceipt(asRecord(validatedRequest), asRecord(writeReceipt))) throw error("MISSING_HOST_RECEIPT");
  if (!Array.isArray(typedIntents)) throw error("MISSING_HOST_RECEIPT");

  const outputs: Record<string, unknown> = { plans: [], map: null, tickets: [], assignees: [] };
  for (const intent of typedIntents) collect(outputs, intent);
  return outputs;
}

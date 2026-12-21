export async function executeConfirmPropagation(input: Record<string, unknown>, deps: { "model-status": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; spoke: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string): never => { throw Object.assign(new Error(code), { code }); };
  const receipts = input["signed spoke delivery receipts"];
  if (!Array.isArray(receipts) || receipts.length === 0) return fail("INVALID_PAYLOAD");
  const confirmed: Record<string, unknown>[] = [];
  const unconfirmed: Record<string, unknown>[] = [];
  for (const value of receipts) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail("INVALID_PAYLOAD");
    const receipt = value as Record<string, unknown>;
    if (typeof receipt.spoke !== "string" || !receipt.spoke || typeof receipt.signature !== "string" || !receipt.signature || typeof receipt.verified !== "boolean" || typeof receipt.delivered !== "boolean") return fail("INVALID_PAYLOAD");
    if (!receipt.verified) return fail("UNAUTHORIZED");
    (receipt.delivered ? confirmed : unconfirmed).push({ spoke: receipt.spoke });
  }
  return { "confirmed and unconfirmed spoke status": { confirmed, unconfirmed } };
}
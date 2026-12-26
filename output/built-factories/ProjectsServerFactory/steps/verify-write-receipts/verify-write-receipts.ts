const invitationKinds = ["invitation", "write_invitation", "create_invitation"];
const matchedFields = ["operation", "actor", "project", "correlationId", "scope"];

function fail(code: string): never {
  const error = new Error(code);
  (error as Error & { code: string }).code = code;
  throw error;
}

function verifyReceipt(intent: Record<string, unknown>, receipt: unknown): void {
  if (receipt === undefined || receipt === null) fail("MISSING_RECEIPT");
  if (typeof receipt !== "object") fail("RECEIPT_MISMATCH");
  const r = receipt as Record<string, unknown>;
  for (const field of matchedFields) {
    if (intent[field] !== undefined && r[field] !== intent[field]) fail("RECEIPT_MISMATCH");
  }
  if (r.success === false || r.error !== undefined) fail("HOST_READ_FAILED");
}

export async function executeVerifyWriteReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const intents = input["write-intents"];
  if (!Array.isArray(intents)) fail("FORBIDDEN_SCOPE");

  const verified: unknown[] = [];
  for (const rawIntent of intents) {
    if (!rawIntent || typeof rawIntent !== "object") fail("FORBIDDEN_SCOPE");
    const intent = rawIntent as Record<string, unknown>;
    const kind = intent.kind ?? intent.type ?? intent.operation;
    const receipt = invitationKinds.includes(kind as string) ? input.invitationWriteReceipt : input.projectWriteReceipt;
    verifyReceipt(intent, receipt);
    verified.push({ intent, receipt });
  }

  return { "verified-write-data": verified };
}

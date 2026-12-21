export async function executeVerifyWriteReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code);
    (error as Error & { code: string }).code = code;
    throw error;
  };

  const intents = input["write-intents"];
  if (!Array.isArray(intents)) fail("FORBIDDEN_SCOPE");

  const projectReceipt = input.projectWriteReceipt;
  const invitationReceipt = input.invitationWriteReceipt;

  const verified: unknown[] = [];
  for (const rawIntent of intents) {
    if (!rawIntent || typeof rawIntent !== "object") fail("FORBIDDEN_SCOPE");
    const intent = rawIntent as Record<string, unknown>;
    const kind = intent.kind ?? intent.type ?? intent.operation;
    const isInvitation = kind === "invitation" || kind === "write_invitation" || kind === "create_invitation";
    const receipt = isInvitation ? invitationReceipt : projectReceipt;
    if (receipt === undefined || receipt === null) fail("MISSING_RECEIPT");
    if (typeof receipt !== "object") fail("RECEIPT_MISMATCH");

    const r = receipt as Record<string, unknown>;
    const pairs: Array<[unknown, unknown]> = [
      [r.operation, intent.operation],
      [r.actor, intent.actor],
      [r.project, intent.project],
      [r.correlationId, intent.correlationId],
      [r.scope, intent.scope],
    ];
    for (const [received, expected] of pairs) {
      if (expected !== undefined && received !== expected) fail("RECEIPT_MISMATCH");
    }
    if (r.success === false || r.error !== undefined) fail("HOST_READ_FAILED");
    verified.push({ intent, receipt });
  }

  return { "verified-write-data": verified };
}

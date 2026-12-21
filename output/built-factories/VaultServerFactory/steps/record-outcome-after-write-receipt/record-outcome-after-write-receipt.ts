export async function executeRecordOutcomeAfterWriteReceipt(input: Record<string, unknown>, deps: { "emit-read-intent": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "emit-write-intent": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const receipt = input["write receipt"];
  const answer = input["signed answer"];
  if (receipt === undefined || answer === undefined) {
    const error = new Error("Missing required input") as Error & { code: string };
    error.code = receipt === undefined ? "WRITE_RECEIPT_MISMATCH" : "SIGNED_ANSWER_INVALID";
    throw error;
  }
  if (!receipt || typeof receipt !== "object" || !answer || typeof answer !== "object") {
    const error = new Error("Invalid receipt or signed answer") as Error & { code: string };
    error.code = "SIGNED_ANSWER_INVALID";
    throw error;
  }
  const r = receipt as Record<string, unknown>;
  const a = answer as Record<string, unknown>;
  const outcome = a.outcome;
  if (outcome !== "approved" && outcome !== "denied" && outcome !== "expired") {
    const error = new Error("Invalid signed answer") as Error & { code: string };
    error.code = "SIGNED_ANSWER_INVALID";
    throw error;
  }
  const receiptId = r.id ?? r.receiptId ?? r["receipt id"];
  const answerReceiptId = a.receiptId ?? a["receipt id"] ?? a.writeReceiptId;
  if (receiptId === undefined || answerReceiptId === undefined || receiptId !== answerReceiptId) {
    const error = new Error("Write receipt does not match signed answer") as Error & { code: string };
    error.code = "WRITE_RECEIPT_MISMATCH";
    throw error;
  }
  return { "approved, denied or expired": outcome };
}
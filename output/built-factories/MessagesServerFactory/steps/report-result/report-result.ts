type Receipt = Record<string, unknown>;
function makeError(code: string, message: string, fields?: Record<string, unknown>): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  if (fields) Object.assign(err, fields);
  return err;
}
const SENT_STATUSES = new Set(["recorded", "sent", "delivered", "confirmed", "completed", "success", "succeeded", "ok"]);
const FAILED_STATUSES = new Set(["failed", "failure", "error", "rejected", "bounced", "undeliverable", "dead-letter", "dead_letter"]);
export async function executeReportResult(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const mismatch = (message: string): never => {
    throw makeError("MISSING_OR_MISMATCHED_HOST_RECEIPT", message);
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) mismatch("Missing host receipt or correlationId.");
  const correlationId = (input as Receipt).correlationId;
  if (typeof correlationId !== "string" || correlationId.trim() === "") mismatch("Missing correlationId.");
  let receiptRaw: unknown = (input as Receipt).receipt;
  if (typeof receiptRaw === "string" && receiptRaw.trim() !== "") {
    try {
      receiptRaw = JSON.parse(receiptRaw);
    } catch {
      mismatch("Missing or mismatched host receipt.");
    }
  }
  if (!receiptRaw || typeof receiptRaw !== "object" || Array.isArray(receiptRaw)) mismatch("Missing or mismatched host receipt.");
  const receipt = receiptRaw as Receipt;
  if (receipt.correlationId !== correlationId) mismatch("Host receipt correlationId does not match correlationId.");
  if (receipt.trusted !== true) mismatch("Host receipt is not trusted.");
  if (receipt.source !== undefined && receipt.source !== "host") mismatch("Host receipt source is not host.");
  const status = typeof receipt.status === "string" ? receipt.status.trim().toLowerCase() : undefined;
  if (receipt.failed === true || (status !== undefined && FAILED_STATUSES.has(status))) {
    return { sent: false, failed: true, unconfirmed: false };
  }
  const unconfirmed = (message: string): never => {
    throw makeError("UNCONFIRMED", message, { sent: false, failed: false, unconfirmed: true });
  };
  if (receipt.confirmed !== true) unconfirmed("Host receipt does not confirm the outcome; do not send again.");
  if (receipt.recorded === false || receipt.sent === false) unconfirmed("Host receipt does not confirm sending; do not send again.");
  if (status !== undefined && status !== "" && !SENT_STATUSES.has(status)) unconfirmed("Host receipt status does not confirm sending; do not send again.");
  if (receipt.recorded !== true && receipt.sent !== true && !(status !== undefined && SENT_STATUSES.has(status))) unconfirmed("Host receipt lacks recorded confirmation; do not send again.");
  return { sent: true, failed: false, unconfirmed: false };
}

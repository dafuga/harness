function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asText(value: unknown): string {
  if (typeof value === "string") return value.toLowerCase();
  if (isRecord(value)) {
    const parts: string[] = [];
    const fields = ["type", "name", "intent", "id", "action", "kind"];
    for (const field of fields) {
      const fieldValue = value[field];
      if (typeof fieldValue === "string") parts.push(fieldValue.toLowerCase());
    }
    return parts.join(" ");
  }
  return "";
}
export async function executeVerifyReceiptBeforeReporting(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
  const correlationId = input.correlationId;
  if (typeof correlationId !== "string" || correlationId.trim() === "") fail("HOST_RECEIPT_MISSING", "Correlation id is missing.");
  const hostReceipt = input.hostReceipt;
  if (hostReceipt === undefined || hostReceipt === null) fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
  if (typeof hostReceipt === "string" && hostReceipt.trim() === "") fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
  if (hostReceipt === false) fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
  if (Array.isArray(hostReceipt) && hostReceipt.length === 0) fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
  if (isRecord(hostReceipt)) {
    if (Object.keys(hostReceipt).length === 0) fail("HOST_RECEIPT_MISSING", "Trusted host receipt is missing.");
    const denyFields = ["trusted", "isTrusted", "verified", "isVerified", "allowed"];
    for (const field of denyFields) {
      if (hostReceipt[field] === false) fail("SCOPE_DENIED", "Host receipt is not trusted for this scope.");
    }
    const status = hostReceipt.status;
    if (typeof status === "string") {
      const s = status.trim().toLowerCase();
      if (s === "denied" || s === "rejected" || s === "invalid" || s === "untrusted") fail("SCOPE_DENIED", "Host receipt is not trusted for this scope.");
    }
    let receiptCorrelation: unknown = undefined;
    let hasReceiptCorrelation = false;
    const correlationFields = ["correlationId", "correlation_id"];
    for (const field of correlationFields) {
      if (field in hostReceipt) {
        receiptCorrelation = hostReceipt[field];
        hasReceiptCorrelation = true;
        break;
      }
    }
    if (hasReceiptCorrelation) {
      if (typeof receiptCorrelation !== "string" || receiptCorrelation.trim() === "") fail("HOST_RECEIPT_MISSING", "Host receipt has no correlation id.");
      if (receiptCorrelation !== correlationId) fail("SCOPE_DENIED", "Host receipt does not match the correlation id.");
    }
    const accepted = ["verify", "receipt", "parts", "contracts", "screenshots", "size", "speed", "reporting", "correlation"];
    const intentFields = ["intents", "typedIntents", "intentTypes", "allowedIntents", "intent"];
    for (const field of intentFields) {
      if (!(field in hostReceipt)) continue;
      const raw = hostReceipt[field];
      const entries: string[] = [];
      if (Array.isArray(raw)) {
        if (raw.length === 0) fail("SCOPE_DENIED", "Host receipt does not cover the typed intents for this step.");
        for (const entry of raw) entries.push(asText(entry));
      } else {
        const text = asText(raw);
        if (text === "") fail("SCOPE_DENIED", "Host receipt does not cover the typed intents for this step.");
        entries.push(text);
      }
      let matched = false;
      for (const entry of entries) {
        for (const token of accepted) {
          if (entry.indexOf(token) !== -1) { matched = true; break; }
        }
        if (matched) break;
      }
      if (!matched) fail("SCOPE_DENIED", "Host receipt does not cover the typed intents for this step.");
    }
  }
  const parts = input.parts;
  if (!Array.isArray(parts)) fail("HANDLER_DATA_UNAVAILABLE", "Handler data unavailable for parts.");
  const contracts = input.contracts;
  if (!Array.isArray(contracts)) fail("HANDLER_DATA_UNAVAILABLE", "Handler data unavailable for contracts.");
  const screenshots = input.screenshots;
  if (!Array.isArray(screenshots)) fail("HANDLER_DATA_UNAVAILABLE", "Handler data unavailable for screenshots.");
  const size = input.size;
  if (size === undefined || size === null || (typeof size === "string" && size.trim() === "") || (typeof size !== "string" && typeof size !== "number") || (typeof size === "number" && !isFinite(size))) fail("HANDLER_DATA_UNAVAILABLE", "Handler data unavailable for size.");
  const speed = input.speed;
  if (speed === undefined || speed === null || (typeof speed === "string" && speed.trim() === "") || (typeof speed !== "string" && typeof speed !== "number") || (typeof speed === "number" && !isFinite(speed))) fail("HANDLER_DATA_UNAVAILABLE", "Handler data unavailable for speed.");
  return { parts, contracts, screenshots, size, speed };
}

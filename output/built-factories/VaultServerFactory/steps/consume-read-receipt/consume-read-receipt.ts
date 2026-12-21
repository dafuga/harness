export async function executeConsumeReadReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const request = input.request;
  const readReceipt = input["read receipt"];

  if (request === undefined || readReceipt === undefined) {
    throw Object.assign(new Error("A required input is missing"), { code: "READ_RECEIPT_MISMATCH" });
  }

  const matches = (a: unknown, b: unknown): boolean => {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
    const aKeys = Object.keys(a as Record<string, unknown>).sort();
    const bKeys = Object.keys(b as Record<string, unknown>).sort();
    return aKeys.length === bKeys.length && aKeys.every((key, i) => key === bKeys[i] && matches((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
  };

  const receipt = readReceipt as Record<string, unknown>;
  const storedRequest = receipt && typeof receipt === "object" && "request" in receipt
    ? receipt.request
    : receipt && typeof receipt === "object" && "trusted stored request" in receipt
      ? receipt["trusted stored request"]
      : undefined;

  if (storedRequest === undefined || !matches(request, storedRequest)) {
    throw Object.assign(new Error("Request does not match the trusted read receipt"), { code: "READ_RECEIPT_MISMATCH" });
  }

  return { "trusted stored request": storedRequest };
}

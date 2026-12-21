type Receipt = {
  trusted?: boolean;
  correlationId?: unknown;
  typedIntents?: unknown;
  intents?: unknown;
};

function fail(code: "SCOPE_DENIED" | "HOST_RECEIPT_MISSING" | "HANDLER_DATA_UNAVAILABLE"): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

export async function executeVerifyReceiptBeforeReporting(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const required = ["parts", "contracts", "screenshots", "size", "speed", "hostReceipt", "correlationId"];
  if (required.some((key) => !(key in input))) {
    fail(input.hostReceipt == null ? "HOST_RECEIPT_MISSING" : "HANDLER_DATA_UNAVAILABLE");
  }

  const receipt = input.hostReceipt as Receipt | null | undefined;
  if (receipt == null) fail("HOST_RECEIPT_MISSING");

  if (receipt.trusted !== true || receipt.correlationId !== input.correlationId) {
    fail("SCOPE_DENIED");
  }

  const typedIntents = receipt.typedIntents ?? receipt.intents;
  const expectedIntents = {
    parts: input.parts,
    contracts: input.contracts,
    screenshots: input.screenshots,
    size: input.size,
    speed: input.speed,
  };
  if (typedIntents === undefined || !sameValue(typedIntents, expectedIntents)) {
    fail("SCOPE_DENIED");
  }

  if (input.parts == null || input.contracts == null || input.screenshots == null || input.size == null || input.speed == null) {
    fail("HANDLER_DATA_UNAVAILABLE");
  }

  return {
    parts: input.parts,
    contracts: input.contracts,
    screenshots: input.screenshots,
    size: input.size,
    speed: input.speed,
  };
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => sameValue(value, b[index]));
  }
  if (a !== null && b !== null && typeof a === "object" && typeof b === "object") {
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    const leftKeys = Object.keys(left).sort();
    const rightKeys = Object.keys(right).sort();
    return leftKeys.length === rightKeys.length && leftKeys.every((key, index) => key === rightKeys[index] && sameValue(left[key], right[key]));
  }
  return false;
}
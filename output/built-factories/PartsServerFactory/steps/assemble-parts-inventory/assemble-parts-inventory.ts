type AssemblyError = Error & { code: "SCOPE_DENIED" | "HOST_RECEIPT_MISSING" | "HANDLER_DATA_UNAVAILABLE" };

function fail(code: AssemblyError["code"], message: string): never {
  const error = new Error(message) as AssemblyError;
  error.code = code;
  throw error;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function revisionOf(value: Record<string, unknown> | undefined): string | undefined {
  if (!value) return undefined;
  const candidates = [value.version, value.revision, value.requestedRevision];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.length > 0) return candidate;
  }
  const scope = record(value.scope);
  return typeof scope?.version === "string" ? scope.version : undefined;
}

export async function executeAssemblePartsInventory(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input.hostReceipt === undefined || input.hostReceipt === null) {
    fail("HOST_RECEIPT_MISSING", "Host receipt is required.");
  }
  if (input.typedIntents === undefined || !Array.isArray(input.typedIntents) || typeof input.correlationId !== "string" || input.correlationId.length === 0) {
    fail("HANDLER_DATA_UNAVAILABLE", "Typed intents and correlationId are required.");
  }

  const receipt = record(input.hostReceipt);
  const intents = input.typedIntents as unknown[];
  const receiptScope = record(receipt?.scope);
  const intentScopes = intents.map(record).filter((x): x is Record<string, unknown> => !!x).map(x => record(x.scope)).filter((x): x is Record<string, unknown> => !!x);
  const project = intentScopes[0]?.project;
  const version = revisionOf(record(intents[0]));
  if (!project || !version || intents.some(item => {
    const intent = record(item);
    const scope = record(intent?.scope);
    return !intent || !scope || scope.project !== project || revisionOf(intent) !== version || (scope.correlationId !== undefined && scope.correlationId !== input.correlationId);
  })) fail("SCOPE_DENIED", "Requested scope or revision is inconsistent.");
  if (receiptScope && ((receiptScope.project !== undefined && receiptScope.project !== project) || (revisionOf(receipt) !== undefined && revisionOf(receipt) !== version))) {
    fail("SCOPE_DENIED", "Host receipt does not authorize the requested scope or revision.");
  }

  const data = record(receipt?.data) ?? record(receipt?.handlerData) ?? receipt;
  const pick = (name: string): unknown => {
    const value = data?.[name];
    if (Array.isArray(value)) {
      const matching = value.filter(entry => {
        const item = record(entry);
        return !item || revisionOf(item) === undefined || revisionOf(item) === version;
      });
      return matching.length ? matching : undefined;
    }
    const item = record(value);
    if (item && revisionOf(item) !== undefined && revisionOf(item) !== version) return undefined;
    return value;
  };
  const parts = pick("parts");
  const contracts = pick("contracts");
  const screenshots = pick("screenshots");
  const size = pick("size") ?? "Not measured";
  const speed = pick("speed") ?? "Not measured";
  if (parts === undefined || contracts === undefined || screenshots === undefined) {
    fail("HANDLER_DATA_UNAVAILABLE", "Handler data for the requested revision is unavailable.");
  }
  return { parts, contracts, screenshots, size, speed };
}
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

function requireInputs(input: Record<string, unknown>): void {
  if (input.hostReceipt === undefined || input.hostReceipt === null) {
    fail("HOST_RECEIPT_MISSING", "Host receipt is required.");
  }
  if (input.typedIntents === undefined || !Array.isArray(input.typedIntents) || typeof input.correlationId !== "string" || input.correlationId.length === 0) {
    fail("HANDLER_DATA_UNAVAILABLE", "Typed intents and correlationId are required.");
  }
}

function inconsistentIntent(item: unknown, project: unknown, version: string, correlationId: unknown): boolean {
  const intent = record(item);
  const scope = record(intent?.scope);
  if (!intent || !scope) return true;
  if (scope.project !== project || revisionOf(intent) !== version) return true;
  return scope.correlationId !== undefined && scope.correlationId !== correlationId;
}

function receiptDenies(receipt: Record<string, unknown> | undefined, project: unknown, version: string): boolean {
  const receiptScope = record(receipt?.scope);
  if (!receiptScope) return false;
  if (receiptScope.project !== undefined && receiptScope.project !== project) return true;
  const revision = revisionOf(receipt);
  return revision !== undefined && revision !== version;
}

function requestedScope(input: Record<string, unknown>, intents: unknown[], receipt: Record<string, unknown> | undefined): string {
  const intentScopes = intents.map(record).filter((x): x is Record<string, unknown> => !!x).map(x => record(x.scope)).filter((x): x is Record<string, unknown> => !!x);
  const project = intentScopes[0]?.project;
  const version = revisionOf(record(intents[0]));
  if (!project || !version || intents.some(item => inconsistentIntent(item, project, version, input.correlationId))) fail("SCOPE_DENIED", "Requested scope or revision is inconsistent.");
  if (receiptDenies(receipt, project, version)) {
    fail("SCOPE_DENIED", "Host receipt does not authorize the requested scope or revision.");
  }
  return version;
}

function otherRevision(item: Record<string, unknown> | undefined, version: string): boolean {
  const revision = item ? revisionOf(item) : undefined;
  return revision !== undefined && revision !== version;
}

function pickFor(data: Record<string, unknown> | undefined, version: string, name: string): unknown {
  const value = data?.[name];
  if (Array.isArray(value)) {
    const matching = value.filter(entry => !otherRevision(record(entry), version));
    return matching.length ? matching : undefined;
  }
  return otherRevision(record(value), version) ? undefined : value;
}

export async function executeAssemblePartsInventory(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  requireInputs(input);
  const receipt = record(input.hostReceipt);
  const version = requestedScope(input, input.typedIntents as unknown[], receipt);
  const data = record(receipt?.data) ?? record(receipt?.handlerData) ?? receipt;
  const pick = (name: string): unknown => pickFor(data, version, name);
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

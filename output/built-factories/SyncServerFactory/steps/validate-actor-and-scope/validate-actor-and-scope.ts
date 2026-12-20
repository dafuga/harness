export async function executeValidateActorAndScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("SCOPE_CHECK_FAILED", "input must be an object");
  }
  const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(input, key) && input[key] !== undefined;
  if (!has("actor") || !has("accountId") || !has("authorizedScope")) {
    fail("SCOPE_CHECK_FAILED", "missing actor, account or authorized scope");
  }
  if (!has("correlationId")) {
    fail("HOST_RECEIPT_MISSING", "missing correlation id");
  }
  if (!has("method") || !has("syncPath")) {
    fail("DISALLOWED_PATH", "missing method or sync path");
  }
  if (!has("sealedChange") || !has("sinceOrder") || !has("expectedPredecessor")) {
    fail("MISSING_CHANGE_IN_CHAIN", "missing sealed change, order or expected predecessor");
  }
  const actor: unknown = input.actor;
  const actorOk: boolean =
    (typeof actor === "string" && actor.trim().length > 0) ||
    (actor !== null && typeof actor === "object" && !Array.isArray(actor) && Object.values(actor as Record<string, unknown>).some((value: unknown) => typeof value === "string" && value.trim().length > 0));
  if (!actorOk) {
    fail("SCOPE_CHECK_FAILED", "invalid actor");
  }
  const accountRaw: unknown = input.accountId;
  const accountOk: boolean =
    (typeof accountRaw === "string" && accountRaw.trim().length > 0) ||
    (typeof accountRaw === "number" && Number.isFinite(accountRaw));
  if (!accountOk) {
    fail("SCOPE_CHECK_FAILED", "invalid accountId");
  }
  const scopeRaw: unknown = input.authorizedScope;
  const scopeOk: boolean =
    (typeof scopeRaw === "string" && scopeRaw.trim().length > 0) ||
    (Array.isArray(scopeRaw) && scopeRaw.length > 0 && scopeRaw.every((entry: unknown) => typeof entry === "string" && entry.trim().length > 0));
  if (!scopeOk) {
    fail("SCOPE_CHECK_FAILED", "invalid authorizedScope");
  }
  const correlationRaw: unknown = input.correlationId;
  const correlationOk: boolean =
    (typeof correlationRaw === "string" && correlationRaw.trim().length > 0) ||
    (typeof correlationRaw === "number" && Number.isFinite(correlationRaw));
  if (!correlationOk) {
    fail("HOST_RECEIPT_MISSING", "invalid correlationId");
  }
  const methodRaw: unknown = input.method;
  if (typeof methodRaw !== "string" || !/^[A-Za-z]+$/.test(methodRaw.trim())) {
    fail("DISALLOWED_PATH", "invalid method");
  }
  const method: string = (methodRaw as string).trim().toUpperCase();
  const pathRaw: unknown = input.syncPath;
  if (typeof pathRaw !== "string" || pathRaw.trim().length === 0 || pathRaw.trim() !== pathRaw) {
    fail("DISALLOWED_PATH", "invalid syncPath");
  }
  const syncPath: string = (pathRaw as string).trim();
  const lowerPath: string = syncPath.toLowerCase();
  const disallowed: boolean =
    !syncPath.startsWith("/") ||
    syncPath.startsWith("//") ||
    syncPath.includes("..") ||
    syncPath.includes("\\") ||
    syncPath.includes("://") ||
    syncPath.includes("//") ||
    /[\s\u0000-\u001f\u007f]/.test(syncPath) ||
    lowerPath.includes("%2e") ||
    lowerPath.includes("%2f") ||
    lowerPath.includes("%5c") ||
    lowerPath.includes("/admin") ||
    lowerPath.includes("/etc/") ||
    lowerPath === "/etc" ||
    lowerPath.includes("/.git") ||
    lowerPath.includes("/node_modules");
  if (disallowed) {
    fail("DISALLOWED_PATH", "syncPath is not allowed");
  }
  const routePart: string = syncPath.split("?")[0].split("#")[0];
  if (!routePart.split("/").includes("sync")) {
    fail("DISALLOWED_PATH", "syncPath is not an allowed sync route");
  }
  const sealedChange: unknown = input.sealedChange;
  const sealedOk: boolean =
    (typeof sealedChange === "string" && sealedChange.trim().length > 0) ||
    (sealedChange !== null && typeof sealedChange === "object" && !Array.isArray(sealedChange) && ["hash", "changeHash", "id", "changeId", "order", "predecessor"].some((key: string) => Object.prototype.hasOwnProperty.call(sealedChange, key)));
  if (!sealedOk) {
    fail("MISSING_CHANGE_IN_CHAIN", "invalid sealedChange");
  }
  const sinceOrder: unknown = input.sinceOrder;
  if (typeof sinceOrder !== "number" || !Number.isInteger(sinceOrder) || sinceOrder < 0) {
    fail("MISSING_CHANGE_IN_CHAIN", "invalid sinceOrder");
  }
  const expectedPredecessor: unknown = input.expectedPredecessor;
  if (!(expectedPredecessor === null || (typeof expectedPredecessor === "string" && expectedPredecessor.trim().length > 0))) {
    fail("MISSING_CHANGE_IN_CHAIN", "invalid expectedPredecessor");
  }
  if (sealedChange !== null && typeof sealedChange === "object" && !Array.isArray(sealedChange)) {
    const sealedRecord = sealedChange as Record<string, unknown>;
    if (typeof sealedRecord.predecessor === "string") {
      if (expectedPredecessor === null || sealedRecord.predecessor !== expectedPredecessor) {
        fail("MISSING_CHANGE_IN_CHAIN", "predecessor does not match expected predecessor");
      }
    }
  }
  const validatedRequest: Record<string, unknown> = {
    actor: actor,
    accountId: String(accountRaw),
    authorizedScope: scopeRaw,
    correlationId: String(correlationRaw),
    method: method,
    syncPath: syncPath,
    sealedChange: sealedChange,
    sinceOrder: sinceOrder,
    expectedPredecessor: expectedPredecessor,
  };
  return { validatedRequest: validatedRequest };
}

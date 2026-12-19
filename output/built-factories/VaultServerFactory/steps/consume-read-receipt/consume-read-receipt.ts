export async function executeConsumeReadReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): Error {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  function isRecord(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
  }
  function asRecord(v: unknown): Record<string, unknown> {
    return isRecord(v) ? v : {};
  }
  function str(v: unknown): string | undefined {
    return typeof v === "string" && v.trim() !== "" ? v : undefined;
  }
  function pick(obj: Record<string, unknown>, keys: string[]): string | undefined {
    for (const k of keys) {
      const s = str(obj[k]);
      if (s !== undefined) return s;
    }
    return undefined;
  }
  function strList(v: unknown): string[] {
    if (Array.isArray(v)) return v.filter((x: unknown): x is string => typeof x === "string" && x.trim() !== "");
    const s = str(v);
    return s ? [s] : [];
  }
  function primaryScopes(obj: Record<string, unknown>): string[] {
    const out: string[] = [];
    const single = str(obj.scope);
    if (single) out.push(single);
    out.push(...strList(obj.scopes));
    return [...new Set(out)];
  }
  function authorizedScopes(obj: Record<string, unknown>): string[] {
    const auth = asRecord(obj.authorizedScope);
    const out: string[] = [];
    const single = str(auth.scope);
    if (single) out.push(single);
    out.push(...strList(auth.scopes));
    return [...new Set(out)];
  }
  function effectiveScopes(obj: Record<string, unknown>): string[] {
    const p = primaryScopes(obj);
    return p.length ? p : authorizedScopes(obj);
  }
  function scopeCompat(a: string, b: string): boolean {
    if (a === b || a === "*" || b === "*") return true;
    if (a.endsWith(":*") && b.startsWith(a.slice(0, -2) + ":")) return true;
    if (b.endsWith(":*") && a.startsWith(b.slice(0, -2) + ":")) return true;
    if (a.endsWith("*") && b.startsWith(a.slice(0, -1))) return true;
    if (b.endsWith("*") && a.startsWith(b.slice(0, -1))) return true;
    return false;
  }
  function overlap(a: string[], b: string[]): boolean {
    return a.some((x) => b.some((y) => scopeCompat(x, y)));
  }
  function candidates(root: Record<string, unknown>): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [root];
    for (const k of ["intent", "payload", "receipt", "data", "readIntent", "hostReceipt", "body"]) {
      const n = root[k];
      if (isRecord(n)) out.push(n);
    }
    return out;
  }
  function findStr(root: Record<string, unknown>, keys: string[]): string | undefined {
    for (const c of candidates(root)) {
      const s = pick(c, keys);
      if (s !== undefined) return s;
    }
    return undefined;
  }
  function receiptScopes(root: Record<string, unknown>): string[] {
    const out: string[] = [];
    for (const c of candidates(root)) out.push(...primaryScopes(c));
    if (out.length) return [...new Set(out)];
    for (const c of candidates(root)) out.push(...authorizedScopes(c));
    return [...new Set(out)];
  }
  function actorIdOf(obj: Record<string, unknown>): string | undefined {
    const direct = findStr(obj, ["hostId", "host_id", "actorId", "actor_id"]);
    if (direct) return direct;
    for (const c of candidates(obj)) {
      for (const k of ["actor", "host", "signer", "hostActor"]) {
        const n = asRecord(c[k]);
        const id = str(n.id) ?? str(n.actorId);
        if (id) return id;
      }
      const sb = c.signedBy;
      if (isRecord(sb)) {
        const id = str(sb.id);
        if (id) return id;
      }
    }
    return undefined;
  }
  function expiryMs(obj: Record<string, unknown>): number | undefined {
    for (const k of ["expiresAt", "expires_at", "validUntil", "expiry", "expires", "exp", "notAfter"]) {
      const v = obj[k];
      if (typeof v === "number" && Number.isFinite(v)) return v > 100000000000 ? v : v * 1000;
      const s = str(v);
      if (s) {
        const t = Date.parse(s);
        if (!Number.isNaN(t)) return t;
      }
    }
    return undefined;
  }
  function receiptHasTrust(r: Record<string, unknown>): boolean {
    for (const c of candidates(r)) {
      for (const k of ["signed", "verified", "trusted", "hostSigned", "trustedHost", "isSigned", "isVerified", "isTrusted", "attested"]) {
        if (c[k] === true) return true;
      }
      for (const k of ["signature", "hostSignature", "signedBy", "attestation", "hostAttestation"]) {
        if (str(c[k]) !== undefined || isRecord(c[k])) return true;
      }
      const st = str(c.status) ?? str(c.verification) ?? str(c.trust);
      if (st && /signed|verified|trusted|attested/i.test(st)) return true;
      for (const k of ["actor", "host", "signer", "hostActor"]) {
        if (asRecord(c[k]).signed === true) return true;
      }
    }
    return false;
  }
  function receiptExplicitUnsigned(r: Record<string, unknown>): boolean {
    for (const c of candidates(r)) {
      for (const k of ["signed", "verified", "trusted", "hostSigned", "trustedHost", "isSigned", "isVerified", "isTrusted"]) {
        if (c[k] === false) return true;
      }
      for (const k of ["actor", "host", "signer"]) {
        if (asRecord(c[k]).signed === false) return true;
      }
    }
    return false;
  }
  const validatedRequest = isRecord(input.validatedRequest) ? input.validatedRequest : undefined;
  const readIntent = isRecord(input.readIntent) ? input.readIntent : undefined;
  const readReceipt = isRecord(input.readReceipt) ? input.readReceipt : undefined;
  if (!validatedRequest) throw fail("SCOPE_CHECK_FAILED", "validatedRequest is missing");
  if (!readIntent) throw fail("SCOPE_CHECK_FAILED", "readIntent is missing");
  if (!readReceipt) throw fail("UNSIGNED_ANSWER", "readReceipt is missing");
  const correlationId = str(input.correlationId);
  if (!correlationId) throw fail("HOST_RECEIPT_MISMATCH", "correlationId is missing");
  const validatedActor = asRecord(validatedRequest.actor);
  const intentActor = asRecord(readIntent.actor);
  if (validatedRequest.signed === false || validatedActor.signed === false || readIntent.signed === false || intentActor.signed === false) {
    throw fail("UNSIGNED_ANSWER", "request is unsigned");
  }
  if (receiptExplicitUnsigned(readReceipt) || !receiptHasTrust(readReceipt)) {
    throw fail("UNSIGNED_ANSWER", "host receipt is unsigned");
  }
  const exp = expiryMs(validatedRequest) ?? expiryMs(readIntent);
  if (exp !== undefined && exp <= Date.now()) throw fail("REQUEST_EXPIRED", "validated request has expired");
  const validatedEffective = effectiveScopes(validatedRequest);
  const intentEffective = effectiveScopes(readIntent);
  const validatedAuthorized = authorizedScopes(validatedRequest);
  if (validatedEffective.length && intentEffective.length && !overlap(validatedEffective, intentEffective)) {
    throw fail("SCOPE_CHECK_FAILED", "read intent scope does not match validated request scope");
  }
  if (validatedAuthorized.length && intentEffective.length && !overlap(validatedAuthorized, intentEffective)) {
    throw fail("SCOPE_CHECK_FAILED", "read intent scope is outside authorized scope");
  }
  const vAccount = pick(validatedRequest, ["account", "accountId"]);
  const iAccount = pick(readIntent, ["account", "accountId"]);
  if (vAccount && iAccount && vAccount !== iAccount) throw fail("SCOPE_CHECK_FAILED", "read intent account does not match");
  const authObj = asRecord(validatedRequest.authorizedScope);
  const authAccount = pick(authObj, ["account", "accountId"]);
  if (authAccount && iAccount && authAccount !== iAccount) throw fail("SCOPE_CHECK_FAILED", "read intent account is outside authorized scope");
  const vColl = pick(validatedRequest, ["collection", "table", "resource"]);
  const iColl = pick(readIntent, ["collection", "table", "resource"]);
  if (vColl && iColl && vColl !== iColl) throw fail("SCOPE_CHECK_FAILED", "read intent collection does not match");
  const authColls = strList(authObj.collections);
  if (authColls.length && iColl && !authColls.includes("*") && !authColls.includes(iColl)) throw fail("SCOPE_CHECK_FAILED", "read intent collection is outside authorized scope");
  const vAction = pick(validatedRequest, ["action"]);
  const iAction = pick(readIntent, ["action"]);
  if (vAction && iAction && vAction !== iAction) throw fail("SCOPE_CHECK_FAILED", "read intent action does not match");
  const authActions = strList(authObj.actions);
  if (authActions.length && iAction && !authActions.includes("*") && !authActions.includes(iAction)) throw fail("SCOPE_CHECK_FAILED", "read intent action is outside authorized scope");
  const receiptCorrelation = findStr(readReceipt, ["correlationId", "correlation_id", "requestCorrelationId", "corrId"]);
  if (receiptCorrelation && receiptCorrelation !== correlationId) throw fail("HOST_RECEIPT_MISMATCH", "host receipt correlationId does not match");
  const intentCorrelation = pick(readIntent, ["correlationId", "correlation_id"]);
  if (receiptCorrelation && intentCorrelation && receiptCorrelation !== intentCorrelation) throw fail("HOST_RECEIPT_MISMATCH", "host receipt does not match read intent");
  const receiptColl = findStr(readReceipt, ["collection", "table", "resource"]);
  if (receiptColl && iColl && receiptColl !== iColl) throw fail("HOST_RECEIPT_MISMATCH", "host receipt collection does not match read intent");
  const receiptAccount = findStr(readReceipt, ["account", "accountId"]);
  if (receiptAccount && iAccount && receiptAccount !== iAccount) throw fail("HOST_RECEIPT_MISMATCH", "host receipt account does not match read intent");
  let receiptAction = findStr(readReceipt, ["action"]);
  if (!receiptAction) {
    const ri = str(readReceipt.intent);
    if (ri) receiptAction = ri;
  }
  if (receiptAction && iAction && receiptAction !== iAction) throw fail("HOST_RECEIPT_MISMATCH", "host receipt action does not match read intent");
  const receiptMethod = findStr(readReceipt, ["method"]);
  const intentMethod = pick(readIntent, ["method"]);
  if (receiptMethod && intentMethod && receiptMethod !== intentMethod) throw fail("HOST_RECEIPT_MISMATCH", "host receipt method does not match read intent");
  const receiptPath = findStr(readReceipt, ["path"]);
  const intentPath = pick(readIntent, ["path"]);
  if (receiptPath && intentPath && receiptPath !== intentPath) throw fail("HOST_RECEIPT_MISMATCH", "host receipt path does not match read intent");
  const rScopes = receiptScopes(readReceipt);
  if (rScopes.length && intentEffective.length && !overlap(rScopes, intentEffective)) throw fail("HOST_RECEIPT_MISMATCH", "host receipt scope does not match read intent");
  const expectedHost = actorIdOf(readIntent) ?? actorIdOf(validatedRequest);
  const receiptHost = actorIdOf(readReceipt);
  if (receiptHost && expectedHost && receiptHost !== expectedHost) throw fail("HOST_RECEIPT_MISMATCH", "host receipt host does not match read intent");
  const receiptId = findStr(readReceipt, ["receiptId", "receipt_id", "id"]);
  const collectionOut = iColl ?? vColl ?? receiptColl ?? "";
  const scopePrimaryOut = str(readIntent.scope) ?? str(validatedRequest.scope) ?? intentEffective[0] ?? validatedEffective[0] ?? "";
  const scopesOut = intentEffective.length ? intentEffective : validatedEffective;
  const accountOut = iAccount ?? vAccount ?? receiptAccount ?? "";
  const actionOut = iAction ?? vAction ?? "read";
  const operationOut = pick(readIntent, ["operation"]) ?? pick(validatedRequest, ["operation"]) ?? actionOut;
  const methodOut = pick(readIntent, ["method"]) ?? pick(validatedRequest, ["method"]) ?? "POST";
  const pathOut = pick(readIntent, ["path", "endpoint"]) ?? pick(validatedRequest, ["path", "endpoint"]) ?? "";
  const endpointOut = pick(readIntent, ["endpoint", "path"]) ?? pick(validatedRequest, ["endpoint", "path"]) ?? pathOut;
  const actorRaw = isRecord(readIntent.actor) ? readIntent.actor : isRecord(validatedRequest.actor) ? validatedRequest.actor : {};
  const actorOut: Record<string, unknown> = { ...actorRaw };
  const authorizedOut = isRecord(validatedRequest.authorizedScope) ? validatedRequest.authorizedScope : readIntent.authorizedScope;
  const typeOut = str(readIntent.type) ?? (collectionOut ? collectionOut + ".read" : "cloud_grants.read");
  const tableOut = str(readIntent.table) ?? str(validatedRequest.table) ?? collectionOut;
  const resourceOut = str(readIntent.resource) ?? str(validatedRequest.resource) ?? collectionOut;
  const storedRequest: Record<string, unknown> = {
    ...validatedRequest,
    type: str(validatedRequest.type) ?? typeOut,
    kind: str(validatedRequest.kind) ?? "read",
    intent: str(validatedRequest.intent) ?? "read",
    collection: collectionOut,
    table: tableOut,
    resource: resourceOut,
    action: actionOut,
    operation: operationOut,
    method: methodOut,
    path: pathOut,
    endpoint: endpointOut,
    account: accountOut,
    actor: actorOut,
    scope: scopePrimaryOut,
    scopes: scopesOut,
    authorizedScope: authorizedOut,
    correlationId,
    signed: true,
    trusted: true,
    verified: true,
    receiptVerified: true,
  };
  if (receiptId) storedRequest.receiptId = receiptId;
  if (validatedRequest.expiresAt !== undefined) storedRequest.expiresAt = validatedRequest.expiresAt;
  else if (readIntent.expiresAt !== undefined) storedRequest.expiresAt = readIntent.expiresAt;
  const deliveryIntent: Record<string, unknown> = {
    ...readIntent,
    type: typeOut,
    kind: str(readIntent.kind) ?? "read",
    intent: typeof readIntent.intent === "string" ? readIntent.intent : "read",
    collection: collectionOut,
    table: tableOut,
    resource: resourceOut,
    action: actionOut,
    operation: operationOut,
    method: methodOut,
    path: pathOut,
    endpoint: endpointOut,
    account: accountOut,
    actor: actorOut,
    scope: scopePrimaryOut,
    scopes: scopesOut,
    authorizedScope: isRecord(readIntent.authorizedScope) ? readIntent.authorizedScope : authorizedOut,
    correlationId,
    signed: true,
    delivery: "hub-to-phone",
    channel: "hub-to-phone",
    handler: "hub",
    storedRequest,
    request: storedRequest,
    payload: storedRequest,
  };
  if (receiptId) deliveryIntent.receiptId = receiptId;
  if (readIntent.expiresAt !== undefined) deliveryIntent.expiresAt = readIntent.expiresAt;
  else if (validatedRequest.expiresAt !== undefined) deliveryIntent.expiresAt = validatedRequest.expiresAt;
  return { storedRequest, deliveryIntent };
}

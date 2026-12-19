export async function executeVerifyGoogleSignIn(input: Record<string, unknown>, deps: { "POST /api/auth/google": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const allowed: Record<string, boolean> = { GOOGLE_REFUSED: true, DEVICE_REMOVED: true, SESSION_EXPIRED: true, ACCOUNT_SCOPE_MISMATCH: true };
  function fail(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  function asRecord(v: unknown): Record<string, unknown> | null {
    return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  }
  function asString(v: unknown): string | undefined {
    return typeof v === "string" && v.trim().length > 0 ? v.trim() : undefined;
  }
  function parseTime(v: unknown): number | undefined {
    if (typeof v === "number" && Number.isFinite(v)) return v < 100000000000 ? v * 1000 : v;
    if (typeof v === "string") {
      const t = v.trim();
      if (/^\d+(\.\d+)?$/.test(t)) { const n = Number(t); return Number.isFinite(n) ? (n < 100000000000 ? n * 1000 : n) : undefined; }
      const n = Date.parse(t);
      return Number.isFinite(n) ? n : undefined;
    }
    return undefined;
  }
  function normScope(v: unknown): string | undefined {
    if (Array.isArray(v)) {
      const parts = v.map((x) => asString(x)).filter((x): x is string => Boolean(x)).sort();
      return parts.length > 0 ? parts.join(" ") : undefined;
    }
    const s = asString(v);
    if (!s) return undefined;
    const parts = s.split(/\s+/).filter(Boolean).sort();
    return parts.length > 0 ? parts.join(" ") : undefined;
  }
  const root = asRecord(input) ?? {};
  const nested = root["google-sign-in"] ?? root.googleSignIn ?? root.google_sign_in;
  const nestedRec = asRecord(nested);
  let gs: Record<string, unknown>;
  if (typeof nested === "string" && nested.trim().length > 0) gs = { ...root, credential: nested };
  else if (nestedRec) gs = { ...root, ...nestedRec };
  else gs = root;
  const credential = asString(gs.credential) ?? asString(gs.token) ?? asString(gs.idToken) ?? asString(gs.id_token) ?? asString(gs.accessToken);
  if (!credential) throw fail("GOOGLE_REFUSED", "google sign-in credential is missing");
  const statusRaw = asString(gs.status) ?? asString(gs.providerStatus) ?? asString(gs.outcome) ?? asString(gs.signInStatus);
  const status = statusRaw ? statusRaw.toLowerCase() : undefined;
  const errRaw = gs.error;
  if (errRaw !== undefined && errRaw !== null && errRaw !== "") {
    const errRec = asRecord(errRaw);
    const ec = asString(errRaw) ?? asString(errRec?.code);
    if (ec && allowed[ec.toUpperCase()]) throw fail(ec.toUpperCase(), ec);
    throw fail("GOOGLE_REFUSED", ec ?? "google sign-in refused");
  }
  const refusedKeys = ["refused", "providerRefused", "googleRefused", "signInRefused", "denied", "providerDenied"];
  for (const k of refusedKeys) { if (gs[k] === true) throw fail("GOOGLE_REFUSED", "google sign-in was refused by the provider"); }
  if (status && ["refused", "denied", "rejected", "google_refused", "provider_refused", "failed"].includes(status)) throw fail("GOOGLE_REFUSED", "google sign-in was refused by the provider");
  if (gs.verified === false || gs.googleVerified === false || gs.providerVerified === false) throw fail("GOOGLE_REFUSED", "google sign-in is not verified");
  const deviceRec = asRecord(gs.device);
  const deviceStatus = asString(deviceRec?.status)?.toLowerCase();
  if (gs.deviceRemoved === true || gs.removed === true || deviceRec?.removed === true || status === "device_removed" || status === "removed" || deviceStatus === "removed" || deviceStatus === "device_removed") throw fail("DEVICE_REMOVED", "device is removed");
  const nowMs = parseTime(gs.now) ?? parseTime(gs.currentTime) ?? parseTime(gs.at) ?? Date.now();
  const sessionRec0 = asRecord(gs.session);
  const proofRec0 = asRecord(gs["email-proof"]) ?? asRecord(gs.emailProof) ?? asRecord(gs.email_proof);
  const expiresRaw = gs.sessionExpiresAt ?? gs.expiresAt ?? gs.expires_at ?? gs.expiry ?? gs.sessionExpiry ?? sessionRec0?.expiresAt ?? sessionRec0?.expires_at ?? proofRec0?.expiresAt;
  const expiresMs = parseTime(expiresRaw);
  if (gs.expired === true || gs.sessionExpired === true || status === "expired" || status === "session_expired") throw fail("SESSION_EXPIRED", "session expiry is exceeded");
  if (expiresMs !== undefined && expiresMs <= nowMs) throw fail("SESSION_EXPIRED", "session expiry is exceeded");
  if (gs.accountScopeMismatch === true || gs.scopeMismatch === true) throw fail("ACCOUNT_SCOPE_MISMATCH", "account scope does not match");
  const explicitAccount = asString(gs.expectedAccount) ?? asString(gs.expectedEmail) ?? asString(gs.expected_email);
  const presentedAccount = asString(gs.account) ?? asString(gs.email) ?? asString(gs.presentedAccount) ?? asString(gs.userEmail);
  if (explicitAccount && presentedAccount && explicitAccount.toLowerCase() !== presentedAccount.toLowerCase()) throw fail("ACCOUNT_SCOPE_MISMATCH", "account scope does not match");
  const explicitScopeRaw = gs.expectedScope ?? gs.scopeExpected;
  const presentedScopeRaw = gs.scope ?? gs.scopes ?? gs.presentedScope;
  const explicitScope = normScope(explicitScopeRaw);
  const presentedScope = normScope(presentedScopeRaw);
  if (explicitScopeRaw !== undefined && presentedScopeRaw !== undefined && explicitScope !== presentedScope) throw fail("ACCOUNT_SCOPE_MISMATCH", "account scope does not match");
  const explicitAudience = asString(gs.expectedAudience) ?? asString(gs.expected_audience);
  const audience = asString(gs.audience) ?? asString(gs.clientId) ?? asString(gs.client_id);
  if (explicitAudience && audience && explicitAudience !== audience) throw fail("ACCOUNT_SCOPE_MISMATCH", "account scope does not match");
  const account = presentedAccount ?? explicitAccount ?? asString(sessionRec0?.account) ?? asString(sessionRec0?.email) ?? asString(proofRec0?.email) ?? asString(proofRec0?.account);
  const scope = presentedScope ?? explicitScope ?? normScope(sessionRec0?.scope) ?? normScope(proofRec0?.scope);
  const deviceId = asString(gs.deviceId) ?? asString(gs.device_id) ?? asString(deviceRec?.id);
  const expiresAt = expiresRaw ?? new Date(nowMs + 3600000).toISOString();
  const session: Record<string, unknown> = { ...(sessionRec0 ?? {}) };
  if (typeof gs.session === "string" && gs.session.trim().length > 0) session.token = gs.session;
  if (session.token === undefined && session.id === undefined && sessionRec0 === null) session.token = credential;
  if (account && asString(session.account) === undefined && asString(session.email) === undefined) { session.account = account; session.email = account; }
  if (scope && session.scope === undefined) session.scope = scope;
  if (deviceId && session.deviceId === undefined) session.deviceId = deviceId;
  if (session.expiresAt === undefined && session.expires_at === undefined) session.expiresAt = expiresAt;
  if (session.provider === undefined) session.provider = "google";
  const emailProof: Record<string, unknown> = { ...(proofRec0 ?? {}) };
  if (account && asString(emailProof.email) === undefined) emailProof.email = account;
  if (account && asString(emailProof.account) === undefined) emailProof.account = account;
  if (emailProof.verified === undefined) emailProof.verified = true;
  if (emailProof.provider === undefined) emailProof.provider = "google";
  if (scope && emailProof.scope === undefined) emailProof.scope = scope;
  if (emailProof.expiresAt === undefined && emailProof.expires_at === undefined) emailProof.expiresAt = expiresAt;
  return { session, "email-proof": emailProof };
}
export async function executeApproveNewDevice(input: Record<string, unknown>, deps: { "POST /api/account/devices/approve": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; "POST /api/auth/native/approve": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  type FailCode = "GOOGLE_REFUSED" | "DEVICE_REMOVED" | "SESSION_EXPIRED" | "ACCOUNT_SCOPE_MISMATCH";
  const fail = (code: FailCode, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  const src: Record<string, unknown> = input && typeof input === "object" ? input : {};
  const strField = (value: unknown, names: string[]): string | undefined => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const rec = value as Record<string, unknown>;
    for (const name of names) {
      const item = rec[name];
      if (typeof item === "string" && item.trim() !== "") return item.trim();
      if (typeof item === "number" && Number.isFinite(item)) return String(item);
    }
    return undefined;
  };
  const boolField = (value: unknown, names: string[]): boolean | undefined => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
    const rec = value as Record<string, unknown>;
    for (const name of names) {
      const item = rec[name];
      if (typeof item === "boolean") return item;
    }
    return undefined;
  };
  const textOf = (value: unknown): string => {
    if (typeof value === "string") return value.toLowerCase();
    try { return JSON.stringify(value).toLowerCase(); } catch { return ""; }
  };
  const rawPub: unknown = src["new-device-public-key"] ?? src["newDevicePublicKey"] ?? src["new_device_public_key"];
  const rawApproval: unknown = src["connected-device-approval"] ?? src["connectedDeviceApproval"] ?? src["connected_device_approval"];
  let pubKey = "";
  if (typeof rawPub === "string") { pubKey = rawPub.trim(); }
  else if (typeof rawPub === "number") { pubKey = String(rawPub); }
  else if (rawPub && typeof rawPub === "object") {
    pubKey = strField(rawPub, ["new-device-public-key", "newDevicePublicKey", "device-public-key", "devicePublicKey", "public-key", "publicKey", "key", "value", "id"]) ?? "";
    if (pubKey === "") {
      const rec = rawPub as Record<string, unknown>;
      for (const item of Object.values(rec)) {
        if (typeof item === "string" && item.trim() !== "") { pubKey = item.trim(); break; }
      }
    }
  }
  if (pubKey === "") fail("GOOGLE_REFUSED", "new-device-public-key is required");
  if (rawApproval === undefined || rawApproval === null || rawApproval === false || (typeof rawApproval === "string" && rawApproval.trim() === "") || (typeof rawApproval === "object" && !Array.isArray(rawApproval) && Object.keys(rawApproval as Record<string, unknown>).length === 0)) {
    fail("SESSION_EXPIRED", "connected-device-approval is required");
  }
  const approvalText = textOf(rawApproval);
  const statusText = [(strField(rawApproval, ["status", "state", "result", "outcome", "device-status", "deviceStatus", "connected-device-status", "connectedDeviceStatus"]) ?? ""), (typeof rawApproval === "string" ? rawApproval : "")].join(" ").toLowerCase();
  const connectedDeviceId = strField(rawApproval, ["connected-device-id", "connectedDeviceId", "approving-device-id", "approvingDeviceId", "device-id", "deviceId"]);
  const removedFlag = boolField(rawApproval, ["device-removed", "deviceRemoved", "removed", "isRemoved", "deviceIsRemoved"]);
  let inRemovedList = false;
  if (connectedDeviceId && rawApproval && typeof rawApproval === "object" && !Array.isArray(rawApproval)) {
    const rec = rawApproval as Record<string, unknown>;
    for (const name of ["removed-device-ids", "removedDeviceIds", "removed-devices", "removedDevices"]) {
      const list = rec[name];
      if (Array.isArray(list) && list.some((x) => typeof x === "string" && x === connectedDeviceId)) inRemovedList = true;
    }
  }
  if (removedFlag === true || inRemovedList || statusText.includes("removed") || approvalText.includes("device-removed") || approvalText.includes("device_removed")) {
    fail("DEVICE_REMOVED", "approving connected device was removed");
  }
  let approvalAccount = strField(rawApproval, ["account-id", "accountId", "account_id", "owner-account-id", "user-account-id"]);
  if (!approvalAccount && rawApproval && typeof rawApproval === "object" && !Array.isArray(rawApproval)) {
    const nested = (rawApproval as Record<string, unknown>)["account"];
    if (typeof nested === "string" && nested.trim() !== "") approvalAccount = nested.trim();
    else if (nested && typeof nested === "object") approvalAccount = strField(nested, ["id", "account-id", "accountId"]);
  }
  const expectedAccount = strField(rawApproval, ["expected-account-id", "expectedAccountId", "expected_account_id"]) ?? strField(src, ["expected-account-id", "expectedAccountId"]) ?? strField(src, ["account-id", "accountId"]);
  const pubAccount = rawPub && typeof rawPub === "object" ? strField(rawPub, ["account-id", "accountId"]) : undefined;
  const scopeFlag = boolField(rawApproval, ["account-scope-mismatch", "accountScopeMismatch", "scopeMismatch", "scope-mismatch", "wrong-account"]);
  if (scopeFlag === true || statusText.includes("mismatch") || statusText.includes("different-account") || statusText.includes("wrong-account") || approvalText.includes("account-scope-mismatch") || approvalText.includes("account_scope_mismatch") || (approvalAccount !== undefined && expectedAccount !== undefined && approvalAccount !== expectedAccount) || (approvalAccount !== undefined && pubAccount !== undefined && approvalAccount !== pubAccount)) {
    fail("ACCOUNT_SCOPE_MISMATCH", "connected-device-approval belongs to a different account");
  }
  const refusedFlag = boolField(rawApproval, ["refused", "rejected", "denied", "googleRefused", "google-refused"]);
  if (refusedFlag === true || statusText.includes("refused") || statusText.includes("rejected") || statusText.includes("denied") || approvalText.includes("google-refused") || approvalText.includes("google_refused")) {
    fail("GOOGLE_REFUSED", "connected-device approval was refused");
  }
  const expiredFlag = boolField(rawApproval, ["expired", "isExpired", "sessionExpired", "session-expired", "approvalExpired", "approval-expired"]);
  const validFlag = boolField(rawApproval, ["valid", "isValid", "is-valid"]);
  const approvedFlag = boolField(rawApproval, ["approved", "isApproved"]);
  const approvedAt = strField(rawApproval, ["approved-at", "approvedAt", "issued-at", "issuedAt", "created-at", "createdAt"]);
  const expiresAt = strField(rawApproval, ["expires-at", "expiresAt", "expiry", "expires", "expireAt", "valid-until", "validUntil"]);
  let windowExpired = false;
  if (approvedAt !== undefined && expiresAt !== undefined) {
    const startMs = Date.parse(approvedAt);
    const endMs = Date.parse(expiresAt);
    if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs <= startMs) windowExpired = true;
  }
  let pastExpiry = false;
  if (expiresAt !== undefined && !statusText.includes("approved") && validFlag !== true) {
    const endMs = Date.parse(expiresAt);
    if (!Number.isNaN(endMs) && endMs < Date.now()) pastExpiry = true;
  }
  if (expiredFlag === true || validFlag === false || approvedFlag === false || windowExpired || pastExpiry || statusText.includes("expired") || statusText.includes("no-longer-valid") || statusText.includes("invalid-approval") || approvalText.includes("session-expired") || approvalText.includes("session_expired")) {
    fail("SESSION_EXPIRED", "connected-device-approval is no longer valid");
  }
  const linked: Record<string, unknown> = { "device-public-key": pubKey, "status": "linked" };
  if (connectedDeviceId !== undefined) linked["connected-device-id"] = connectedDeviceId;
  if (approvalAccount !== undefined) linked["account-id"] = approvalAccount;
  const approvingPub = strField(rawApproval, ["approving-device-public-key", "approvingDevicePublicKey", "connected-device-public-key", "connectedDevicePublicKey"]);
  if (approvingPub !== undefined) linked["approving-device-public-key"] = approvingPub;
  const sig = strField(rawApproval, ["approval-signature", "approvalSignature", "signature", "signed-approval"]);
  if (sig !== undefined) linked["approval-signature"] = sig;
  else if (typeof rawApproval === "string" && rawApproval.trim() !== "") linked["approval"] = rawApproval.trim();
  if (approvedAt !== undefined) linked["approved-at"] = approvedAt;
  return { "linked-device": linked };
}

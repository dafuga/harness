export async function executeDetermineGateState(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  }
  function normalize(value: string): string {
    return value
      .trim()
      .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1-$2")
      .toLowerCase()
      .replace(/[\s_]+/g, "-")
      .replace(/[^a-z0-9-]/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
  }
  function mapString(raw: string): string | null {
    const n = normalize(raw);
    const compact = n.replace(/-/g, "");
    if (
      n === "signed-out" || n === "sign-out" || n === "logged-out" || n === "logout" ||
      n === "unauthenticated" || n === "not-authenticated" || n === "no-session" ||
      n === "anonymous" || compact === "signedout" || compact === "loggedout" ||
      compact === "unauth" || n === "none" || n === "no-auth"
    ) return "signed-out";
    if (
      n === "pairing-required" || n === "requires-pairing" || n === "needs-pairing" ||
      n === "awaiting-pairing" || n === "device-pairing-required" || n === "pending-pairing" ||
      n === "pairing" || n === "awaiting-confirmation" || n === "incomplete-pairing" ||
      compact === "pairingrequired" || n.includes("pairing") || n.includes("pair")
    ) return "pairing-required";
    if (
      n === "signed-in" || n === "sign-in" || n === "logged-in" || n === "login" ||
      n === "authenticated" || n === "active" || n === "confirmed" || n === "paired" ||
      compact === "signedin" || compact === "loggedin"
    ) return "signed-in";
    if (n.includes("signed-out") || n.includes("logged-out") || n.includes("unauthenticated")) return "signed-out";
    if (n.includes("signed-in") || n.includes("logged-in") || n.includes("authenticated")) return "signed-in";
    return null;
  }
  function isInvalidDeviceCode(value: unknown): boolean {
    if (typeof value !== "string" && typeof value !== "number") return true;
    const s = String(value).trim();
    return s.length === 0 || /\s/.test(s);
  }
  function isInvalidPairingConfirmation(value: unknown): boolean {
    if (typeof value === "boolean") return false;
    if (typeof value === "string") {
      const mapped = mapString(value);
      const n = normalize(value);
      return !(mapped !== null || n === "confirmed" || n === "confirm" || n === "pending" || n === "unconfirmed" || n === "false" || n === "true");
    }
    return true;
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("UNKNOWN_GATE_STATE", "auth-state is required");
  }
  const raw: unknown = "auth-state" in input ? input["auth-state"] : ("authState" in input ? input["authState"] : undefined);
  if (raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "")) {
    fail("UNKNOWN_GATE_STATE", "auth-state is required");
  }
  let gateState: string | null = null;
  if (typeof raw === "string") {
    gateState = mapString(raw);
  } else if (typeof raw === "boolean") {
    gateState = raw ? "signed-in" : "signed-out";
  } else if (typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const has = (k: string) => k in obj && obj[k] !== undefined && obj[k] !== null;
    const get = (keys: string[]) => {
      for (const k of keys) if (has(k)) return obj[k];
      return undefined;
    };
    const deviceCode = get(["deviceCode", "device-code", "device_code"]);
    const pairingConfirmation = get(["pairingConfirmation", "pairing-confirmation", "pairingConfirmed", "pairing-confirmed", "confirmation"]);
    const pairingRequiredFlag = get(["pairingRequired", "pairing-required", "isPairingRequired", "requiresPairing", "needsPairing"]);
    const authenticatedFlag = get(["authenticated", "isAuthenticated", "signedIn", "isSignedIn", "loggedIn", "isLoggedIn"]);
    if (authenticatedFlag !== undefined) {
      if (typeof authenticatedFlag !== "boolean") fail("UNKNOWN_GATE_STATE", "unrecognised auth-state");
      gateState = authenticatedFlag ? "signed-in" : "signed-out";
    }
    if (!gateState && pairingRequiredFlag !== undefined) {
      if (typeof pairingRequiredFlag !== "boolean") fail("UNKNOWN_GATE_STATE", "unrecognised auth-state");
      gateState = pairingRequiredFlag ? "pairing-required" : null;
    }
    if (!gateState && pairingConfirmation !== undefined) {
      if (isInvalidPairingConfirmation(pairingConfirmation)) {
        fail("INVALID_PAIRING_CONFIRMATION", "invalid pairing confirmation");
      }
      if (pairingConfirmation === true) gateState = "signed-in";
      else if (pairingConfirmation === false) gateState = "pairing-required";
      else if (typeof pairingConfirmation === "string") {
        const pc = normalize(pairingConfirmation);
        if (pc === "true" || pc === "confirmed" || pc === "confirm") gateState = "signed-in";
        else if (pc === "false" || pc === "pending" || pc === "unconfirmed") gateState = "pairing-required";
      }
    }
    if (!gateState) {
      const stateValue = get(["auth-state", "authState", "gate-state", "gateState", "state", "status", "type", "value", "name"]);
      if (typeof stateValue === "string" && stateValue.trim() !== "") gateState = mapString(stateValue);
      else if (typeof stateValue === "boolean") gateState = stateValue ? "signed-in" : "signed-out";
    }
    if (!gateState && deviceCode !== undefined) {
      gateState = "pairing-required";
    }
    if (gateState === "pairing-required") {
      if (deviceCode !== undefined && isInvalidDeviceCode(deviceCode)) {
        fail("INVALID_DEVICE_CODE", "invalid device code");
      }
      if (pairingConfirmation !== undefined && isInvalidPairingConfirmation(pairingConfirmation)) {
        fail("INVALID_PAIRING_CONFIRMATION", "invalid pairing confirmation");
      }
    }
  }
  if (!gateState) {
    fail("UNKNOWN_GATE_STATE", "unrecognised auth-state");
  }
  return { "gate-state": gateState };
}

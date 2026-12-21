export async function executeAuthenticateCaller(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const caller = input.caller;
  const action = input.action;
  if (caller === undefined || action === undefined) fail("UNAUTHENTICATED");

  if (typeof caller !== "object" || caller === null || Array.isArray(caller)) {
    fail("UNAUTHENTICATED");
  }

  const identity = caller as Record<string, unknown>;
  const hasHmacIdentity = identity.hmacAuthenticated === true ||
    identity.hmacValid === true ||
    identity.authenticated === true;
  const hasOwnerSessionScope = identity.ownerSessionScope === true ||
    identity.ownerSession === true ||
    identity.sessionScope === "owner" ||
    (Array.isArray(identity.scopes) && identity.scopes.includes("owner"));

  if (!hasHmacIdentity && !hasOwnerSessionScope) fail("UNAUTHENTICATED");

  return { "authenticated-caller": caller };
}
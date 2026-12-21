export async function executeEmitReadIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const authorized = input["authorized-request"];
  if (!authorized || typeof authorized !== "object") fail("MISSING_RECEIPT");
  const value = authorized as Record<string, unknown>;
  const actor = value.actor as Record<string, unknown> | undefined;
  const scope = value.authorizedScope as Record<string, unknown> | undefined;
  const request = value.request as Record<string, unknown> | undefined;

  if (!actor || !scope || !request) fail("MISSING_RECEIPT");
  if (actor.member !== true) fail("NOT_MEMBER");
  if (typeof actor.account !== "string" || scope.account !== actor.account || typeof scope.scope !== "string") fail("FORBIDDEN_SCOPE");
  if (typeof request.action !== "string" || typeof request.scope !== "string") fail("RECEIPT_MISMATCH");
  if (request.scope !== scope.scope) fail("FORBIDDEN_SCOPE");

  const routes: Record<string, { method: string; path: string; scope: string }> = {
    "list-projects": { method: "GET", path: "/api/projects", scope: "projects" },
    "list-github-repositories": { method: "GET", path: "/api/github/repositories", scope: "github" },
    "get-github-status": { method: "GET", path: "/api/github/status", scope: "github" }
  };
  const route = routes[request.action];
  if (!route) fail("RECEIPT_MISMATCH");
  if (scope.scope !== route.scope) fail("FORBIDDEN_SCOPE");

  return {
    "read-intents": [{
      method: route.method,
      path: route.path,
      account: actor.account,
      scope: route.scope,
      correlationId: typeof value.correlationId === "string" ? value.correlationId : undefined
    }]
  };
}
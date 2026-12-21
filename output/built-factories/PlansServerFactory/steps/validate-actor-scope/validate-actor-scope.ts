export async function executeValidateActorScope(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const invalid = (): never => { throw Object.assign(new Error("Invalid request"), { code: "INVALID_REQUEST" }); };
  const denied = (): never => { throw Object.assign(new Error("Scope denied"), { code: "SCOPE_DENIED" }); };
  for (const key of ["actor", "authorizedScope", "project", "correlationId", "request"]) {
    if (!(key in input)) invalid();
  }
  const actor = input.actor;
  const scope = input.authorizedScope;
  const project = input.project;
  const correlationId = input.correlationId;
  const request = input.request;
  if (actor == null || scope == null || project == null || typeof correlationId !== "string" || !correlationId.trim()) invalid();
  if (typeof request !== "object" || request === null || Array.isArray(request)) invalid();

  const record = (value: unknown): Record<string, unknown> | null =>
    typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
  const actorRec = record(actor);
  const projectRec = record(project);
  const actorId = actorRec ? actorRec.accountId ?? actorRec.account ?? actorRec.id : actor;
  const projectId = projectRec ? projectRec.projectId ?? projectRec.id ?? projectRec.name : project;
  if (typeof actorId !== "string" || !actorId.trim() || typeof projectId !== "string" || !projectId.trim()) invalid();

  const scopeRec = record(scope);
  let allowed = false;
  if (scope === true) allowed = true;
  else if (typeof scope === "string") allowed = scope === projectId || scope === `${actorId}:${projectId}`;
  else if (Array.isArray(scope)) allowed = scope.some((x) => x === projectId || x === `${actorId}:${projectId}`);
  else if (scopeRec) {
    const a = scopeRec.actorId ?? scopeRec.actor ?? scopeRec.accountId;
    const p = scopeRec.projectId ?? scopeRec.project;
    allowed = (a === undefined || a === actorId) && (p === projectId || (Array.isArray(scopeRec.projects) && scopeRec.projects.includes(projectId)));
  }
  if (!allowed) denied();

  const forbidden = /(?:^|[_-])(?:path|filepath|command|cmd|exec|shell|secret|credential|password|token|api.?key)(?:$|[_-])/i;
  const inspect = (x: unknown, depth: number): boolean => {
    if (depth > 20) return false;
    if (Array.isArray(x)) return x.every((v) => inspect(v, depth + 1));
    if (typeof x === "object" && x !== null) return Object.entries(x).every(([k, v]) => !forbidden.test(k) && inspect(v, depth + 1));
    return true;
  };
  if (!inspect(request, 0)) invalid();
  return { validatedRequest: request };
}
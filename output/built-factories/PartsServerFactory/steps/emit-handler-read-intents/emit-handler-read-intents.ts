export async function executeEmitHandlerReadIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return fail("HANDLER_DATA_UNAVAILABLE", "scopedRequest handler data is unavailable");
  }
  const scopedRequest = input["scopedRequest"];
  if (!scopedRequest || typeof scopedRequest !== "object" || Array.isArray(scopedRequest)) {
    return fail("HANDLER_DATA_UNAVAILABLE", "scopedRequest handler data is unavailable");
  }
  const request = scopedRequest as Record<string, unknown>;
  const project = request["project"];
  const version = request["version"];
  const actor = request["actor"];
  if (typeof project !== "string" || project.trim() === "" || typeof version !== "string" || version.trim() === "" || typeof actor !== "string" || actor.trim() === "") {
    return fail("HANDLER_DATA_UNAVAILABLE", "scopedRequest is missing project, version, or actor handler data");
  }
  const authorizedScope = request["authorizedScope"];
  if (!authorizedScope || typeof authorizedScope !== "object" || Array.isArray(authorizedScope)) {
    return fail("SCOPE_DENIED", "scopedRequest has no authorized scope");
  }
  const scope = authorizedScope as Record<string, unknown>;
  const actors = scope["actors"];
  const projects = scope["projects"];
  const versions = scope["versions"];
  if (!Array.isArray(actors) || !Array.isArray(projects) || !Array.isArray(versions)) {
    return fail("SCOPE_DENIED", "scopedRequest authorized scope is incomplete");
  }
  if (!actors.includes(actor) || !projects.includes(project) || !versions.includes(version)) {
    return fail("SCOPE_DENIED", "scopedRequest is outside the authorized scope");
  }
  const correlationId = request["correlationId"];
  if (typeof correlationId !== "string" || correlationId.trim() === "") {
    return fail("HOST_RECEIPT_MISSING", "scopedRequest is missing its host receipt correlationId");
  }
  const typedInputRecords = request["typedInputRecords"];
  if (typedInputRecords !== undefined && !Array.isArray(typedInputRecords)) {
    return fail("HANDLER_DATA_UNAVAILABLE", "scopedRequest typedInputRecords handler data is unavailable");
  }
  const scopeSummary = {
    project: project,
    version: version,
    actor: actor,
    actors: actors.slice(),
    projects: projects.slice(),
    versions: versions.slice()
  };
  const base = {
    scope: scopeSummary,
    correlationId: correlationId,
    typedInputRecords: Array.isArray(typedInputRecords) ? typedInputRecords.slice() : []
  };
  const typedIntents = [
    {
      ...base,
      name: "read-code-and-designs",
      type: "handler.read",
      kind: "code-designs",
      intent: "read-code-and-designs",
      action: "read",
      method: "GET",
      route: "/api/explore",
      endpoint: "/api/explore",
      path: "/api/explore",
      resource: "code-and-designs-in-git",
      source: "git",
      description: "Read code and designs in git via GET /api/explore"
    },
    {
      ...base,
      name: "read-screenshot",
      type: "handler.read",
      kind: "screenshot",
      intent: "read-screenshot",
      action: "read",
      method: "GET",
      route: "/api/explore/screenshot/[file]",
      endpoint: "/api/explore/screenshot/[file]",
      path: "/api/explore/screenshot/[file]",
      resource: "screenshots",
      file: "[file]",
      description: "Read screenshots via GET /api/explore/screenshot/[file]"
    },
    {
      ...base,
      name: "read-measures",
      type: "handler.read",
      kind: "measures",
      intent: "read-measures",
      action: "read",
      method: "GET",
      route: "/api/explore/measures",
      endpoint: "/api/explore/measures",
      path: "/api/explore/measures",
      resource: "measurements",
      description: "Read measurements via GET /api/explore/measures"
    }
  ];
  return { typedIntents: typedIntents };
}

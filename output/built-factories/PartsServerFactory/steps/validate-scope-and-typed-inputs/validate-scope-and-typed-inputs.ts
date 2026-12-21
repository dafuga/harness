export async function executeValidateScopeAndTypedInputs(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: "SCOPE_DENIED" | "HOST_RECEIPT_MISSING" | "HANDLER_DATA_UNAVAILABLE"): never => {
    const error = new Error(code) as Error & { code: string };
    error.code = code;
    throw error;
  };

  const required = ["project", "version", "actor", "authorizedScope", "correlationId", "typedInputRecords"];
  if (!input || typeof input !== "object" || required.some((key) => !(key in input))) {
    fail("HANDLER_DATA_UNAVAILABLE");
  }

  const { project, version, actor, authorizedScope, correlationId, typedInputRecords } = input;
  if (typeof project !== "string" || !project || typeof version !== "string" || !version || typeof actor !== "string" || !actor) {
    fail("HANDLER_DATA_UNAVAILABLE");
  }
  if (!authorizedScope || typeof authorizedScope !== "object" || Array.isArray(authorizedScope)) {
    fail("HANDLER_DATA_UNAVAILABLE");
  }

  const scope = authorizedScope as Record<string, unknown>;
  const actorAllowed = scope.actor === actor || (Array.isArray(scope.actors) && scope.actors.includes(actor));
  const projectAllowed = scope.project === project || (Array.isArray(scope.projects) && scope.projects.includes(project));
  const versionAllowed = scope.version === version || (Array.isArray(scope.versions) && scope.versions.includes(version));
  if (!actorAllowed || !projectAllowed || !versionAllowed) fail("SCOPE_DENIED");

  if (typeof correlationId !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(correlationId)) {
    fail("HANDLER_DATA_UNAVAILABLE");
  }
  if (!Array.isArray(typedInputRecords)) fail("HANDLER_DATA_UNAVAILABLE");

  const safeRecords: Record<string, unknown>[] = [];
  for (const item of typedInputRecords) {
    if (!item || typeof item !== "object" || Array.isArray(item)) fail("HANDLER_DATA_UNAVAILABLE");
    const record = item as Record<string, unknown>;
    if (typeof record.name !== "string" || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(record.name) || typeof record.type !== "string") {
      fail("HANDLER_DATA_UNAVAILABLE");
    }
    if (/(path|command|exec|shell)/i.test(record.name) || Object.keys(record).some((key) => /(path|command|exec|shell)/i.test(key))) {
      fail("SCOPE_DENIED");
    }
    if (Object.keys(record).some((key) => /(secret|password|token|credential|api.?key)/i.test(key))) {
      fail("HANDLER_DATA_UNAVAILABLE");
    }

    const value = record.value;
    const valid = record.type === "string" ? typeof value === "string"
      : record.type === "number" ? typeof value === "number" && Number.isFinite(value)
      : record.type === "boolean" ? typeof value === "boolean"
      : record.type === "json" ? value !== null && typeof value === "object"
      : false;
    if (!valid) fail("HANDLER_DATA_UNAVAILABLE");
    safeRecords.push({ name: record.name, type: record.type, value });
  }

  return { scopedRequest: { project, version, actor, correlationId, typedInputRecords: safeRecords } };
}
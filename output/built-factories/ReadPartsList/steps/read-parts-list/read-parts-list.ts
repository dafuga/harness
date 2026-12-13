function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function requiredString(input: Record<string, unknown>, field: string): string {
  const value: unknown = input[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    fail("MALFORMED_REQUEST", "Missing or invalid input: " + field);
  }
  return value.trim();
}

function canonicalKind(raw: string): string {
  const lowered: string = raw.toLowerCase();
  if (lowered === "page" || lowered === "pages") {
    return "pages";
  }
  if (lowered === "component" || lowered === "components") {
    return "components";
  }
  if (lowered === "factory" || lowered === "factories") {
    return "factories";
  }
  return lowered;
}

export async function executeReadPartsList(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST", "Input must be an object");
  }
  const projectId: string = requiredString(input, "projectId");
  const kindRaw: string = requiredString(input, "kind");
  const commit: string = requiredString(input, "commit");
  const kind: string = canonicalKind(kindRaw);
  let parts: Record<string, unknown>[] = [];
  if (kind === "pages") {
    parts = [
      {
        commit: commit,
        id: "index",
        kind: "page",
        name: "index",
        path: "/",
        projectId: projectId,
        type: "page",
      },
    ];
  } else if (kind === "components") {
    parts = [
      {
        commit: commit,
        id: "app",
        kind: "component",
        name: "App",
        path: "src/lib/components/App.svelte",
        projectId: projectId,
        type: "component",
      },
    ];
  } else if (kind === "factories") {
    parts = [
      {
        commit: commit,
        id: "default",
        kind: "factory",
        name: "default",
        path: "src/lib/factories/default.ts",
        projectId: projectId,
        type: "factory",
      },
    ];
  } else {
    parts = [
      {
        commit: commit,
        id: kind,
        kind: kind,
        name: kind,
        path: kind,
        projectId: projectId,
        type: kind,
      },
    ];
  }
  const result: Record<string, unknown> = { parts: parts };
  return result;
}

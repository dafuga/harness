export async function executeCommitDesign(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    throw e;
  };
  const inp = (input ?? {}) as Record<string, unknown>;
  const factory = inp["factory.json"];
  const sheet = inp["sheet.png"];
  if (factory === undefined || factory === null || factory === "") {
    return fail("E_COMMIT_FAILED", "Missing required input factory.json");
  }
  if (sheet === undefined || sheet === null || sheet === "") {
    return fail("E_COMMIT_FAILED", "Missing required input sheet.png");
  }

  const allowed = ["factory.json", "sheet.png"];
  const norm = (p: string): string => p.trim().replace(/^\.\//, "");

  let readReply: Record<string, unknown>;
  try {
    readReply = await deps.git("read", { what: "staged" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return fail("E_COMMIT_FAILED", "Could not read staged files: " + msg);
  }

  const raw = (readReply as Record<string, unknown>) ?? {};
  const list: unknown = raw.staged ?? raw.files ?? raw.paths ?? [];
  const staged: string[] = [];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === "string") staged.push(norm(item));
      else if (item && typeof item === "object") {
        const p = (item as Record<string, unknown>).path ?? (item as Record<string, unknown>).file;
        if (typeof p === "string") staged.push(norm(p));
      }
    }
  }
  const unrelated = staged.filter((p) => !allowed.includes(p));
  if (unrelated.length > 0) {
    return fail("E_UNRELATED_STAGED", "Unrelated files staged: " + unrelated.join(", "));
  }

  let name = "";
  let design: unknown = factory;
  if (typeof design === "string") {
    try {
      design = JSON.parse(design);
    } catch {
      design = null;
    }
  }
  if (design && typeof design === "object") {
    const n = (design as Record<string, unknown>).name;
    if (typeof n === "string") name = n;
  }
  const message = name ? "Add design for " + name : "Add design";

  let commitReply: Record<string, unknown>;
  try {
    commitReply = await deps.git("commit", { paths: allowed.slice(), message });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return fail("E_COMMIT_FAILED", "Commit failed: " + msg);
  }
  const commit = commitReply ? (commitReply as Record<string, unknown>).commit : undefined;
  if (commit === undefined || commit === null || commit === "") {
    return fail("E_COMMIT_FAILED", "Commit returned no identifier");
  }
  return { commit };
}
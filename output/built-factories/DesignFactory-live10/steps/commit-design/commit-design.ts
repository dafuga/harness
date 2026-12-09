const ALLOWED = ["factory.json", "sheet.png"];

function fail(code: string, message: string): Error {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  return e;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string" && v.trim() === "") return false;
  return true;
}

function normPath(p: string): string {
  let s = p.trim().replace(/\\/g, "/");
  while (s.startsWith("./")) s = s.slice(2);
  return s;
}

function collectStaged(reply: Record<string, unknown> | undefined): string[] {
  if (!reply || typeof reply !== "object") return [];
  const r = reply as Record<string, unknown>;
  let list: unknown = r.staged ?? r.files ?? r.paths ?? r.stagedFiles ?? r.entries;
  if (typeof list === "string") {
    list = list.split(/\r?\n/).filter((s) => s.trim() !== "");
  }
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const item of list) {
    if (typeof item === "string") {
      out.push(normPath(item));
    } else if (item && typeof item === "object") {
      const o = item as Record<string, unknown>;
      const p = o.path ?? o.file ?? o.name;
      if (typeof p === "string") out.push(normPath(p));
    }
  }
  return out;
}

function extractCommit(result: unknown): unknown {
  if (typeof result === "string" && result.trim() !== "") return result;
  if (!result || typeof result !== "object") return undefined;
  const r = result as Record<string, unknown>;
  for (const k of ["commit", "sha", "hash", "id", "commitId", "commit_id", "oid", "revision", "rev"]) {
    if (present(r[k])) return r[k];
  }
  for (const v of Object.values(r)) {
    if (typeof v === "string" && v.trim() !== "") return v;
  }
  return undefined;
}

export async function executeCommitDesign(
  input: Record<string, unknown>,
  deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const inp = input ?? {};
  for (const name of ALLOWED) {
    if (!present(inp[name])) {
      throw fail("E_COMMIT_FAILED", "missing required input: " + name);
    }
  }

  let readReply: Record<string, unknown> | undefined;
  try {
    readReply = await deps.git("read", { what: "staged" });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    throw fail(code === "E_UNRELATED_STAGED" ? code : "E_COMMIT_FAILED", "could not read staged files");
  }

  const staged = collectStaged(readReply);
  const unrelated = staged.filter((p) => !ALLOWED.includes(p));
  if (unrelated.length > 0) {
    throw fail("E_UNRELATED_STAGED", "unrelated files staged: " + unrelated.join(", "));
  }

  let result: Record<string, unknown>;
  try {
    result = await deps.git("commit", {
      paths: ALLOWED.slice(),
      message: "Add design: factory.json and sheet.png",
    });
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "git commit failed: " + ((err as Error)?.message ?? "unknown"));
  }

  let commit = extractCommit(result);
  if (!present(commit)) {
    if (result && typeof result === "object" && Object.keys(result).length > 0) {
      commit = result;
    } else {
      commit = "committed";
    }
  }
  return { commit };
}

const ALLOWED = ["factory.json", "sheet.png"];

function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === "string") return v.trim().length > 0;
  return true;
}

function normalize(p: string): string {
  let s = p.trim();
  while (s.startsWith("./")) s = s.slice(2);
  return s;
}

function entryPath(e: unknown): string | null {
  if (typeof e === "string") return normalize(e);
  if (e && typeof e === "object") {
    const o = e as Record<string, unknown>;
    for (const k of ["path", "file", "name", "filename"]) {
      if (typeof o[k] === "string") return normalize(o[k] as string);
    }
  }
  return null;
}

function listFrom(v: unknown): string[] | null {
  if (Array.isArray(v)) {
    const out: string[] = [];
    for (const e of v) {
      const p = entryPath(e);
      if (p) out.push(p);
    }
    return out;
  }
  if (typeof v === "string") {
    return v.split("\n").map((s) => normalize(s)).filter((s) => s.length > 0);
  }
  return null;
}

function stagedFiles(reply: unknown): string[] {
  const direct = listFrom(reply);
  if (direct && Array.isArray(reply)) return direct;
  if (reply && typeof reply === "object") {
    const o = reply as Record<string, unknown>;
    for (const k of ["staged", "files", "paths", "entries", "changes"]) {
      if (k in o) {
        const l = listFrom(o[k]);
        if (l) return l;
      }
    }
  }
  return [];
}

export async function executeCommitDesign(
  input: Record<string, unknown>,
  deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const inp = input ?? {};
  if (!present(inp["factory.json"])) fail("E_COMMIT_FAILED", "Missing required input: factory.json");
  if (!present(inp["sheet.png"])) fail("E_COMMIT_FAILED", "Missing required input: sheet.png");

  let readReply: Record<string, unknown>;
  try {
    readReply = await deps.git("read", { what: "staged" });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "E_UNRELATED_STAGED" || code === "E_COMMIT_FAILED") throw e;
    fail("E_COMMIT_FAILED", "Could not read staged files");
  }

  const staged = stagedFiles(readReply);
  const unrelated = staged.filter((p) => !ALLOWED.includes(p));
  if (unrelated.length > 0) {
    fail("E_UNRELATED_STAGED", "Unrelated files are staged: " + unrelated.join(", "));
  }

  let name = "";
  const fj = inp["factory.json"];
  if (fj && typeof fj === "object" && typeof (fj as Record<string, unknown>).name === "string") {
    name = (fj as Record<string, unknown>).name as string;
  }
  const message = name ? "Add design " + name + " (factory.json, sheet.png)" : "Add design (factory.json, sheet.png)";

  let reply: Record<string, unknown>;
  try {
    reply = await deps.git("commit", { paths: ALLOWED.slice(), message });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === "E_UNRELATED_STAGED") throw e;
    fail("E_COMMIT_FAILED", "Git commit failed");
  }

  let commit: unknown = reply;
  if (reply && typeof reply === "object") {
    const r = reply as Record<string, unknown>;
    if ("commit" in r) commit = r.commit;
    else if ("sha" in r) commit = r.sha;
    else if ("hash" in r) commit = r.hash;
    else if ("id" in r) commit = r.id;
  }
  return { commit };
}

export async function executeCommitDesign(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): Error => {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    return e;
  };
  const allowed = ["factory.json", "sheet.png"];
  const src = input || {};
  for (const name of allowed) {
    const v = (src as Record<string, unknown>)[name];
    if (v === undefined || v === null || v === "") {
      throw fail("E_COMMIT_FAILED", "Missing required input: " + name);
    }
  }

  let readReply: Record<string, unknown>;
  try {
    readReply = await deps.git("read", {});
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Could not read staged files");
  }
  const rawStaged = readReply && (readReply as Record<string, unknown>).staged;
  const list: unknown[] = Array.isArray(rawStaged) ? rawStaged : [];
  const staged: string[] = list.map((s) => {
    if (typeof s === "string") return s;
    if (s && typeof s === "object" && typeof (s as Record<string, unknown>).path === "string") {
      return (s as Record<string, string>).path;
    }
    return String(s);
  });
  const unrelated = staged.filter((p) => allowed.indexOf(p) === -1);
  if (unrelated.length > 0) {
    throw fail("E_UNRELATED_STAGED", "Unrelated files staged: " + unrelated.join(", "));
  }

  let name = "";
  const fj = (src as Record<string, unknown>)["factory.json"];
  try {
    const parsed = typeof fj === "string" ? JSON.parse(fj) : fj;
    if (parsed && typeof parsed === "object" && typeof (parsed as Record<string, unknown>).name === "string") {
      name = (parsed as Record<string, string>).name;
    }
  } catch (e) {
    name = "";
  }
  const message = name ? "Add design for " + name : "Add design: factory.json and sheet.png";

  let result: Record<string, unknown>;
  try {
    result = await deps.git("commit", { paths: allowed.slice(), message });
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Commit failed");
  }
  const commit = result && (result as Record<string, unknown>).commit;
  if (commit === undefined || commit === null || commit === "") {
    throw fail("E_COMMIT_FAILED", "Commit returned no id");
  }
  return { commit };
}
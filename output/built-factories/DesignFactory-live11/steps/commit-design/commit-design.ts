function fail(code, message) {
  const e = new Error(message || code);
  e.code = code;
  return e;
}

function toPath(entry) {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    const p = entry.path ?? entry.file ?? entry.name;
    if (typeof p === "string") return p;
  }
  return "";
}

function normalize(p) {
  return String(p).trim().replace(/^\.\//, "");
}

function listStaged(res) {
  if (!res || typeof res !== "object") return [];
  const raw = res.staged ?? res.paths ?? res.files ?? res.entries ?? [];
  if (!Array.isArray(raw)) return [];
  return raw.map(toPath).map(normalize).filter((p) => p.length > 0);
}

export async function executeCommitDesign(input, deps) {
  const inp = input && typeof input === "object" ? input : {};
  const factory = inp["factory.json"];
  const sheet = inp["sheet.png"];
  if (factory === undefined || factory === null || factory === "") {
    throw fail("E_COMMIT_FAILED", "Missing required input: factory.json");
  }
  if (sheet === undefined || sheet === null || sheet === "") {
    throw fail("E_COMMIT_FAILED", "Missing required input: sheet.png");
  }

  let name = "design";
  try {
    const parsed = typeof factory === "string" ? JSON.parse(factory) : factory;
    if (parsed && typeof parsed.name === "string" && parsed.name.trim()) {
      name = parsed.name.trim();
    }
  } catch (_) {
    // keep default name
  }

  const allowed = ["factory.json", "sheet.png"];

  let staged;
  try {
    const res = await deps.git("read", { what: "staged" });
    staged = listStaged(res);
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Could not read staged files: " + (err && err.message ? err.message : String(err)));
  }

  const unrelated = staged.filter((p) => !allowed.includes(p));
  if (unrelated.length > 0) {
    throw fail("E_UNRELATED_STAGED", "Unrelated files staged: " + unrelated.join(", "));
  }

  let result;
  try {
    result = await deps.git("commit", {
      paths: allowed.slice(),
      message: "Add design " + name + " (factory.json and sheet.png)",
    });
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Commit failed: " + (err && err.message ? err.message : String(err)));
  }

  const r = result && typeof result === "object" ? result : {};
  const commit = r.commit ?? r.sha ?? r.id ?? r.hash;
  if (commit === undefined || commit === null || commit === "") {
    throw fail("E_COMMIT_FAILED", "Commit produced no identifier");
  }
  return { commit };
}
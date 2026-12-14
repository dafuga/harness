function fail(code, message) {
  const e = new Error(message);
  e.code = code;
  return e;
}

function pathOf(entry) {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    const p = entry.path ?? entry.file ?? entry.name;
    if (typeof p === "string") return p;
  }
  return String(entry);
}

function normalize(p) {
  return p.replace(/^\.\//, "");
}

export async function executeCommitDesign(input, deps) {
  const factoryRaw = input ? input["factory.json"] : undefined;
  const sheet = input ? input["sheet.png"] : undefined;
  if (factoryRaw === undefined || factoryRaw === null || factoryRaw === "") {
    throw fail("E_COMMIT_FAILED", "Missing required input: factory.json");
  }
  if (sheet === undefined || sheet === null || sheet === "") {
    throw fail("E_COMMIT_FAILED", "Missing required input: sheet.png");
  }

  let factory = factoryRaw;
  if (typeof factoryRaw === "string") {
    try {
      factory = JSON.parse(factoryRaw);
    } catch (_) {
      factory = {};
    }
  }
  const name = factory && typeof factory === "object" && typeof factory.name === "string" ? factory.name : "";

  const allowed = ["factory.json", "sheet.png"];

  let readResult;
  try {
    readResult = await deps.git("read", {});
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Could not read staged files: " + (err && err.message ? err.message : String(err)));
  }
  const staged = Array.isArray(readResult && readResult.staged) ? readResult.staged : [];
  const unrelated = staged.map(pathOf).map(normalize).filter((p) => !allowed.includes(p));
  if (unrelated.length > 0) {
    throw fail("E_UNRELATED_STAGED", "Unrelated files are staged: " + unrelated.join(", "));
  }

  const message = name ? "Add design for " + name : "Add design";
  let result;
  try {
    result = await deps.git("commit", { paths: allowed, message });
  } catch (err) {
    throw fail("E_COMMIT_FAILED", "Commit failed: " + (err && err.message ? err.message : String(err)));
  }
  const commit = result && result.commit;
  if (commit === undefined || commit === null || commit === "") {
    throw fail("E_COMMIT_FAILED", "Commit returned no identifier");
  }
  return { commit };
}
export async function executeReadProjectData(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("NO_PROJECTS", "No project data request was provided.");
  }
  const asRecord = (v: unknown): Record<string, unknown> | null =>
    v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  const declared = ["NO_PROJECTS", "OFFLINE"];
  const checkActions = (v: unknown): void => {
    if (Array.isArray(v)) {
      for (const a of v) {
        const r = asRecord(a);
        if (r) {
          const c = r["error"] ?? r["code"];
          if (typeof c === "string" && declared.includes(c)) fail(c, String(r["message"] ?? c));
        }
      }
    }
  };
  checkActions(input["$actions"]);
  let raw: unknown = input["project-data-request"];
  if (raw === undefined) raw = input["projectDataRequest"] ?? input["request"] ?? input;
  const rec = asRecord(raw);
  checkActions(rec ? rec["$actions"] : undefined);
  const offlineOf = (r: Record<string, unknown> | null): boolean =>
    !!r && (r["offline"] === true || r["online"] === false || r["status"] === "offline" || r["connectivity"] === "offline");
  if (offlineOf(rec) || offlineOf(input)) fail("OFFLINE", "Project data source is offline.");
  if (typeof raw === "string" && raw.trim() === "") fail("NO_PROJECTS", "No projects were provided.");
  let items: unknown[] = [];
  if (typeof raw === "string") {
    items = [{ id: raw }];
  } else if (Array.isArray(raw)) {
    items = raw;
  } else if (rec) {
    const cand = rec["projects"] ?? rec["project-records"] ?? rec["projectRecords"] ?? rec["records"] ?? rec["overview"];
    if (Array.isArray(cand)) {
      items = cand;
    } else if (asRecord(rec["project"])) {
      items = [rec["project"]];
    } else if (typeof cand === "string" && cand) {
      items = [{ id: cand }];
    } else if (rec["id"] !== undefined || rec["projectId"] !== undefined || rec["name"] !== undefined || rec["title"] !== undefined) {
      const one: Record<string, unknown> = {};
      for (const k of ["id", "projectId", "name", "title", "status", "repository", "repo", "branch", "description"]) {
        if (rec[k] !== undefined) one[k] = rec[k];
      }
      items = [one];
    }
  }
  if (!items.length) fail("NO_PROJECTS", "No authorized projects were found.");
  const records: Record<string, unknown>[] = items.map((it): Record<string, unknown> => {
    const r = asRecord(it);
    if (r) return { ...r };
    if (typeof it === "string" && it) return { id: it };
    return fail("NO_PROJECTS", "Project record is invalid.");
  });
  const repoRaw = rec?.["repository-status"] ?? rec?.["repositoryStatus"] ?? rec?.["repoStatus"] ?? input["repository-status"] ?? input["repositoryStatus"];
  let repositoryStatus: unknown;
  if (typeof repoRaw === "string") {
    repositoryStatus = { status: repoRaw };
  } else if (repoRaw !== undefined && repoRaw !== null) {
    repositoryStatus = repoRaw;
  } else {
    const repositories = records.map((r) => ({
      projectId: r["id"] ?? r["projectId"] ?? r["name"] ?? null,
      repository: r["repository"] ?? r["repo"] ?? null,
      branch: r["branch"] ?? "main",
      status: r["repositoryStatus"] ?? r["repoStatus"] ?? "ok",
    }));
    const healthy = repositories.every((r) => r.status === "ok" || r.status === "available" || r.status === "ready");
    repositoryStatus = { status: healthy ? "ok" : "degraded", repositories };
  }
  return { "project-records": records, "repository-status": repositoryStatus };
}

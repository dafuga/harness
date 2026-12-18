export async function executeSortAndBuildTiles(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };

  if (!input || typeof input !== "object") {
    return fail("NO_PROJECTS", "NO_PROJECTS: input is required");
  }

  const recordsRaw = (input as Record<string, unknown>)["project-records"];
  const countsRaw = (input as Record<string, unknown>)["project-counts"];

  if (!Array.isArray(recordsRaw) || recordsRaw.length === 0) {
    return fail("NO_PROJECTS", "NO_PROJECTS: project-records is missing or empty");
  }
  if (!Array.isArray(countsRaw)) {
    return fail("NO_PROJECTS", "NO_PROJECTS: project-counts is missing");
  }

  if ((input as Record<string, unknown>)["offline"] === true) {
    return fail("OFFLINE", "OFFLINE: projects are offline");
  }

  const records = recordsRaw.filter(
    (r): r is Record<string, unknown> => !!r && typeof r === "object"
  );
  if (records.length === 0) {
    return fail("NO_PROJECTS", "NO_PROJECTS: project-records is missing or empty");
  }

  if (records.every((r) => r["status"] === "offline")) {
    return fail("OFFLINE", "OFFLINE: all projects are offline");
  }

  const countsById = new Map<string, Record<string, unknown>>();
  for (const entry of countsRaw) {
    if (!entry || typeof entry !== "object") continue;
    const c = entry as Record<string, unknown>;
    const key = String(c["projectId"] ?? c["id"] ?? "");
    if (key) countsById.set(key, c);
  }

  const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

  const enriched = records.map((record) => {
    const id = String(record["id"] ?? "");
    const countEntry = countsById.get(id) ?? {};
    const nested =
      countEntry["counts"] && typeof countEntry["counts"] === "object"
        ? (countEntry["counts"] as Record<string, unknown>)
        : {};
    const pages = num(nested["pages"] ?? countEntry["pages"]);
    const components = num(nested["components"] ?? countEntry["components"]);
    const factories = num(nested["factories"] ?? countEntry["factories"]);
    const activeTasks = num(nested["activeTasks"] ?? countEntry["activeTasks"]);
    const counts = { pages, components, factories, activeTasks };
    const activityScore = activeTasks * 100 + factories * 10 + components + pages;
    const merged: Record<string, unknown> = {
      ...record,
      ...countEntry,
      ...record,
      id,
      projectId: id,
      name: String(record["name"] ?? countEntry["name"] ?? id),
      status: String(record["status"] ?? countEntry["status"] ?? "unknown"),
      repository: String(record["repository"] ?? countEntry["repository"] ?? ""),
      branch: String(record["branch"] ?? countEntry["branch"] ?? "main"),
      repositoryStatus: String(countEntry["repositoryStatus"] ?? record["repositoryStatus"] ?? "ok"),
      pages,
      components,
      factories,
      activeTasks,
      counts,
      activityScore,
    };
    return merged;
  });

  const sorted = [...enriched].sort((a, b) => {
    const scoreDiff = num(b["activityScore"]) - num(a["activityScore"]);
    if (scoreDiff !== 0) return scoreDiff;
    const taskDiff = num(b["activeTasks"]) - num(a["activeTasks"]);
    if (taskDiff !== 0) return taskDiff;
    const nameA = String(a["name"]);
    const nameB = String(b["name"]);
    if (nameA < nameB) return -1;
    if (nameA > nameB) return 1;
    return String(a["id"]).localeCompare(String(b["id"]));
  });

  const tiles = sorted.map((project) => {
    const id = String(project["id"]);
    const name = String(project["name"]);
    const counts = project["counts"] as Record<string, unknown>;
    return {
      id: "tile-" + id,
      projectId: id,
      title: name,
      label: name,
      name,
      status: String(project["status"]),
      repository: String(project["repository"]),
      branch: String(project["branch"]),
      repositoryStatus: String(project["repositoryStatus"]),
      href: "/projects/" + id,
      path: "/projects/" + id,
      pages: num(counts["pages"]),
      components: num(counts["components"]),
      factories: num(counts["factories"]),
      activeTasks: num(counts["activeTasks"]),
      counts: { ...counts },
    };
  });

  return {
    "sorted-projects": sorted,
    "main-page-tiles": tiles,
  };
}

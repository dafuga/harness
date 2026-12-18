export async function executeFormatProjectsStates(input: Record<string, unknown>, deps: { read: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  const fail = (code: string, message: string): Error => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  const source = (input && typeof input === "object") ? input : {} as Record<string, unknown>;
  const pickArray = (...keys: string[]): unknown[] | undefined => {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(source, key)) {
        const value = source[key];
        if (Array.isArray(value)) return value;
        if (value === null || value === undefined) return [];
        return [];
      }
    }
    return undefined;
  };
  const sortedRaw = pickArray("sorted-projects", "sortedProjects", "projects");
  const tilesRaw = pickArray("main-page-tiles", "mainPageTiles", "tiles");
  const flagObjects: Record<string, unknown>[] = [source];
  const nestedKeys = ["meta", "context", "flags", "view", "stateInfo"];
  for (const key of nestedKeys) {
    const nested = source[key];
    if (nested && typeof nested === "object" && !Array.isArray(nested)) flagObjects.push(nested as Record<string, unknown>);
  }
  const isOfflineFlag = (): boolean => {
    for (const obj of flagObjects) {
      if (obj["offline"] === true || obj["is-offline"] === true || obj["isOffline"] === true) return true;
      if (obj["online"] === false || obj["is-online"] === false || obj["isOnline"] === false) return true;
      const stringKeys = ["network-status", "networkStatus", "connection-status", "connectionStatus", "connectivity", "connection", "state", "status", "projects-state", "projectsState", "view-state", "viewState", "mode", "network"];
      for (const key of stringKeys) {
        const value = obj[key];
        if (typeof value === "string" && value.toLowerCase() === "offline") return true;
      }
    }
    return false;
  };
  const isLoadingFlag = (): boolean => {
    for (const obj of flagObjects) {
      if (obj["loading"] === true || obj["is-loading"] === true || obj["isLoading"] === true) return true;
      const stringKeys = ["state", "status", "loading-state", "loadingState", "projects-state", "projectsState", "view-state", "viewState", "mode"];
      for (const key of stringKeys) {
        const value = obj[key];
        if (typeof value === "string") {
          const lowered = value.toLowerCase();
          if (lowered === "loading" || lowered === "pending") return true;
        }
      }
    }
    return false;
  };
  if (sortedRaw === undefined && tilesRaw === undefined) {
    if (isOfflineFlag()) throw fail("OFFLINE", "Offline: projects cannot be loaded.");
    throw fail("NO_PROJECTS", "No projects input was provided.");
  }
  const projects = (sortedRaw ?? []) as Record<string, unknown>[];
  const tiles = (tilesRaw ?? []) as Record<string, unknown>[];
  const baseEntries = tiles.length > 0 ? tiles : projects;
  const toText = (value: unknown): string | undefined => typeof value === "string" && value.length > 0 ? value : undefined;
  const toCount = (value: unknown): number => typeof value === "number" && Number.isFinite(value) ? value : 0;
  const items = baseEntries.map((entry) => {
    const record = (entry && typeof entry === "object") ? entry as Record<string, unknown> : {} as Record<string, unknown>;
    const countsRaw = (record["counts"] && typeof record["counts"] === "object") ? record["counts"] as Record<string, unknown> : {};
    const projectId = toText(record["projectId"]) ?? toText(record["id"]);
    const title = toText(record["title"]) ?? toText(record["name"]) ?? toText(record["label"]) ?? "Untitled project";
    const href = toText(record["href"]) ?? toText(record["path"]) ?? (projectId ? "/projects/" + projectId : null);
    return {
      id: toText(record["id"]) ?? projectId ?? null,
      projectId: projectId ?? null,
      title,
      name: toText(record["name"]) ?? title,
      label: toText(record["label"]) ?? title,
      status: toText(record["status"]) ?? null,
      repository: toText(record["repository"]) ?? null,
      branch: toText(record["branch"]) ?? null,
      repositoryStatus: toText(record["repositoryStatus"]) ?? null,
      href,
      path: href,
      pages: toCount(countsRaw["pages"] ?? record["pages"]),
      components: toCount(countsRaw["components"] ?? record["components"]),
      factories: toCount(countsRaw["factories"] ?? record["factories"]),
      activeTasks: toCount(countsRaw["activeTasks"] ?? record["activeTasks"]),
      counts: {
        pages: toCount(countsRaw["pages"] ?? record["pages"]),
        components: toCount(countsRaw["components"] ?? record["components"]),
        factories: toCount(countsRaw["factories"] ?? record["factories"]),
        activeTasks: toCount(countsRaw["activeTasks"] ?? record["activeTasks"])
      }
    };
  });
  const entriesOffline = items.length > 0 && items.every((item) => {
    const repoStatus = typeof item.repositoryStatus === "string" ? item.repositoryStatus.toLowerCase() : "";
    const status = typeof item.status === "string" ? item.status.toLowerCase() : "";
    return status === "offline" || repoStatus === "offline" || repoStatus === "unreachable";
  });
  let state = "ready";
  let message: string | null = null;
  if (isOfflineFlag() || entriesOffline) {
    state = "offline";
    message = "You are offline. Projects will refresh when you reconnect.";
  } else if (isLoadingFlag()) {
    state = "loading";
    message = "Loading projects...";
  } else if (items.length === 0) {
    state = "empty";
    message = "No projects yet.";
  }
  const view = {
    state,
    status: state,
    visible: true,
    hidden: false,
    showProjectsCard: true,
    showCard: true,
    title: "Projects",
    message,
    isEmpty: state === "empty",
    isLoading: state === "loading",
    isOffline: state === "offline",
    isReady: state === "ready",
    count: items.length,
    total: items.length,
    projects,
    tiles,
    items
  };
  return { "projects-list-view": view };
}

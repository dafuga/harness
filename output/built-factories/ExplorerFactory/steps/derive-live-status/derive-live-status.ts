export async function executeDeriveLiveStatus(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const source: Record<string, unknown> = input && typeof input === "object" ? input : {};
  const pickArray = (keys: string[]): unknown[] | undefined => {
    for (const key of keys) {
      const value = source[key];
      if (Array.isArray(value)) return value;
      if (value !== undefined && value !== null) return [value];
    }
    return undefined;
  };
  const normalize = (value: unknown): string =>
    typeof value === "string" ? value.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const asRecord = (value: unknown): Record<string, unknown> | null =>
    value !== null && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  const nonEmpty = (value: unknown): boolean => {
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (value !== null && typeof value === "object") return Object.keys(value as Record<string, unknown>).length > 0;
    return value !== undefined && value !== null && value !== false;
  };
  const screenshotKeys = [
    "screenshotMetadata", "screenshot_metadata", "screenshot", "screenshots",
    "screenshotPath", "screenshot_path", "screenshotUrl", "screenshot_url",
    "imagePath", "capture", "capturedScreenshot",
  ];
  const findScreenshot = (value: unknown, depth: number): unknown => {
    if (depth > 4 || value === null || value === undefined) return undefined;
    if (Array.isArray(value)) {
      for (const item of value) {
        const found = findScreenshot(item, depth + 1);
        if (nonEmpty(found)) return found;
      }
      return undefined;
    }
    const record = asRecord(value);
    if (!record) return undefined;
    for (const key of screenshotKeys) {
      if (nonEmpty(record[key])) return record[key];
    }
    for (const key of ["metadata", "details", "evidence", "captureDetails"]) {
      const found = findScreenshot(record[key], depth + 1);
      if (nonEmpty(found)) return found;
    }
    return undefined;
  };
  const topLevelScreenshot = (): unknown => {
    for (const key of ["screenshot-metadata", "screenshotMetadata", "screenshot_metadata", "screenshot", "screenshots"]) {
      if (nonEmpty(source[key])) return source[key];
    }
    return undefined;
  };
  const registeredUnits = pickArray(["registered-units", "registeredUnits", "registered_units"]);
  if (!registeredUnits || registeredUnits.length === 0) {
    fail("NO_REGISTERED_UNITS", "No registered units were supplied.");
  }
  const activeFactories = pickArray([
    "active-domain-factories-filtered", "activeDomainFactoriesFiltered",
    "active-domain-factories", "activeDomainFactories", "active-factories",
  ]);
  if (!activeFactories || activeFactories.length === 0) {
    fail("NO_ACTIVE_FACTORIES", "No active domain factories were supplied.");
  }
  const mountedRoutes = pickArray(["mounted-routes", "mountedRoutes", "mounted_routes"]);
  const builtSteps = pickArray(["built-factory-steps", "builtFactorySteps", "built_factory_steps"]);
  if (!mountedRoutes || !builtSteps) {
    fail("MISSING_SCREENSHOT_METADATA", "Mounted routes and built factory steps are required to derive status.");
  }
  const routes: unknown[] = mountedRoutes as unknown[];
  const steps: unknown[] = builtSteps as unknown[];
  const factories: unknown[] = activeFactories as unknown[];
  const sharedScreenshot = topLevelScreenshot();
  for (const route of routes) {
    if (asRecord(route) && !nonEmpty(sharedScreenshot) && !nonEmpty(findScreenshot(route, 0))) {
      fail("MISSING_SCREENSHOT_METADATA", "A mounted route is missing screenshot metadata.");
    }
  }
  const candidatesOf = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    const record = asRecord(value);
    if (!record) return [];
    const out: string[] = [];
    for (const key of ["id", "factoryId", "factory_id", "factory", "factoryName", "name", "path", "route", "url"]) {
      const v = record[key];
      if (typeof v === "string" && v.trim().length > 0) out.push(v);
    }
    const nestedFactory = asRecord(record["factory"]);
    if (nestedFactory) {
      for (const key of ["id", "name", "path"]) {
        const v = nestedFactory[key];
        if (typeof v === "string") out.push(v);
      }
    }
    return out;
  };
  const factoryStrings = (value: unknown): string[] => {
    if (typeof value === "string") return [value];
    const record = asRecord(value);
    if (!record) return [];
    const out: string[] = [];
    for (const key of ["id", "name", "path"]) {
      const v = record[key];
      if (typeof v === "string" && v.trim().length > 0) out.push(v);
    }
    return out;
  };
  const matchesFactory = (entry: unknown, factory: unknown): boolean => {
    const entryNorms = candidatesOf(entry).map(normalize).filter((s) => s.length > 0);
    const factoryNorms = factoryStrings(factory).map(normalize).filter((s) => s.length > 0);
    for (const e of entryNorms) {
      for (const f of factoryNorms) {
        if (e === f) return true;
        if (f.length >= 4 && e.includes(f)) return true;
        if (e.length >= 4 && f.includes(e)) return true;
      }
    }
    return false;
  };
  const anyMatch = (entries: unknown[], factory: unknown): boolean =>
    entries.some((entry) => matchesFactory(entry, factory));
  const routeMatchesAnyFactory = routes.some((route) => factories.some((f) => matchesFactory(route, f)));
  const stepMatchesAnyFactory = steps.some((step) => factories.some((f) => matchesFactory(step, f)));
  const statuses = factories.map((factory, index) => {
    const record = asRecord(factory);
    const id = record && typeof record["id"] === "string" ? (record["id"] as string) : typeof factory === "string" ? factory : "factory-" + String(index + 1);
    const name = record && typeof record["name"] === "string" ? (record["name"] as string) : id;
    const path = record && typeof record["path"] === "string" ? (record["path"] as string) : null;
    const mounted = anyMatch(routes, factory) || (factories.length === 1 && routes.length > 0 && !routeMatchesAnyFactory);
    const built = anyMatch(steps, factory) || (factories.length === 1 && steps.length > 0 && !stepMatchesAnyFactory);
    const status = mounted ? "Live" : built ? "Built" : "Design-only";
    const entry: Record<string, unknown> = {
      id,
      name,
      path,
      status,
      mounted,
      built,
    };
    if (mounted) {
      const matchedRoute = routes.find((route) => matchesFactory(route, factory));
      const screenshot = nonEmpty(sharedScreenshot)
        ? sharedScreenshot
        : matchedRoute !== undefined
          ? findScreenshot(matchedRoute, 0)
          : findScreenshot(routes, 0);
      if (nonEmpty(screenshot)) entry["screenshotMetadata"] = screenshot;
    }
    return entry;
  });
  return { statuses };
}

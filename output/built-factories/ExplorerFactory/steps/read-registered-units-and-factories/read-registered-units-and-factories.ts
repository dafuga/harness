export async function executeReadRegisteredUnitsAndFactories(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const source: Record<string, unknown> = input && typeof input === "object" ? input : {};
  const exact = (keys: string[]): unknown => {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(source, key)) return source[key];
    }
    return undefined;
  };
  const byHint = (hint: string): unknown => {
    for (const key of Object.keys(source)) {
      if (key.toLowerCase().includes(hint)) return source[key];
    }
    return undefined;
  };
  const normalize = (value: unknown): unknown[] => {
    if (Array.isArray(value)) return value.filter((item) => item !== null && item !== undefined && item !== "");
    if (typeof value === "string") return value.trim() ? [value] : [];
    if (value && typeof value === "object") {
      const record = value as Record<string, unknown>;
      const listKeys = ["entries", "files", "items", "units", "factories", "list", "data", "registered-units", "active-domain-factories"];
      for (const key of listKeys) {
        if (Array.isArray(record[key])) return normalize(record[key]);
      }
      return Object.keys(record).length ? [value] : [];
    }
    return [];
  };
  const screenshot = exact(["screenshot-metadata", "screenshotMetadata", "screenshot_metadata", "screenshot"]);
  if (screenshot !== undefined && normalize(screenshot).length === 0) {
    fail("MISSING_SCREENSHOT_METADATA", "Screenshot metadata is required but missing.");
  }
  const unitsValue = exact(["specification/units", "specificationUnits", "registered-units", "registeredUnits", "units"]) ?? byHint("unit");
  const factoriesValue = exact(["designs/factories", "designsFactories", "active-domain-factories", "activeDomainFactories", "factories"]) ?? byHint("factor");
  const registeredUnits = normalize(unitsValue);
  if (!registeredUnits.length) fail("NO_REGISTERED_UNITS", "No registered units were found in specification/units.");
  const activeDomainFactories = normalize(factoriesValue);
  if (!activeDomainFactories.length) fail("NO_ACTIVE_FACTORIES", "No active domain factories were found in designs/factories.");
  return { "registered-units": registeredUnits, "active-domain-factories": activeDomainFactories };
}

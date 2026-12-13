export async function executeLoadCheckTabletLayout(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  function fail(message: string): never {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  }
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function toNumber(value: unknown): number | null {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim().length > 0) {
      const parsed = Number(value.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
    return null;
  }
  function pickNumber(record: Record<string, unknown>, keys: string[]): number | null {
    for (const key of keys) {
      if (Object.prototype.hasOwnProperty.call(record, key) && record[key] !== undefined) {
        const parsed = toNumber(record[key]);
        if (parsed === null) fail("MALFORMED_REQUEST: checkTabletLayout contains an invalid numeric field: " + key);
        if ((parsed as number) < 0) fail("MALFORMED_REQUEST: checkTabletLayout contains a negative numeric field: " + key);
        return parsed;
      }
    }
    return null;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("MALFORMED_REQUEST: input must be an object");
  const raw: unknown = (input as Record<string, unknown>).checkTabletLayout;
  if (raw === undefined || raw === null) fail("MALFORMED_REQUEST: checkTabletLayout is required");
  let data: Record<string, unknown>;
  if (raw === true || raw === "tablet") {
    data = { width: 768, height: 1024, elements: [] };
  } else if (Array.isArray(raw)) {
    data = { elements: raw };
  } else if (isRecord(raw)) {
    data = raw;
  } else {
    fail("MALFORMED_REQUEST: checkTabletLayout must be an object");
    data = {};
  }
  const recognizable = ["width", "height", "viewportWidth", "viewportHeight", "deviceWidth", "deviceHeight", "screenWidth", "screenHeight", "viewport", "dimensions", "size", "screen", "window", "elements", "items", "sections", "children", "layout", "breakpoint", "orientation", "device", "id", "name"];
  const hasRecognizable = recognizable.some((key) => Object.prototype.hasOwnProperty.call(data, key));
  if (!hasRecognizable || Object.keys(data).length === 0) fail("MALFORMED_REQUEST: checkTabletLayout does not contain recognizable layout data");
  const nested: Record<string, unknown> = {};
  for (const key of ["viewport", "dimensions", "size", "screen", "window"]) {
    const value = data[key];
    if (value !== undefined) {
      if (!isRecord(value)) fail("MALFORMED_REQUEST: checkTabletLayout." + key + " must be an object");
      Object.assign(nested, value);
    }
  }
  let width = pickNumber(data, ["width", "viewportWidth", "deviceWidth", "screenWidth"]);
  if (width === null) width = pickNumber(nested, ["width", "viewportWidth", "deviceWidth", "screenWidth"]);
  let height = pickNumber(data, ["height", "viewportHeight", "deviceHeight", "screenHeight"]);
  if (height === null) height = pickNumber(nested, ["height", "viewportHeight", "deviceHeight", "screenHeight"]);
  if ((width !== null && width <= 0) || (height !== null && height <= 0)) fail("MALFORMED_REQUEST: checkTabletLayout dimensions must be positive");
  let elementsRaw: unknown = undefined;
  for (const key of ["elements", "items", "sections", "children"]) {
    if (Object.prototype.hasOwnProperty.call(data, key)) { elementsRaw = data[key]; break; }
  }
  if (elementsRaw === undefined && isRecord(data.layout) && Object.prototype.hasOwnProperty.call(data.layout, "elements")) elementsRaw = (data.layout as Record<string, unknown>).elements;
  let elements: unknown[] = [];
  if (elementsRaw !== undefined) {
    if (!Array.isArray(elementsRaw)) fail("MALFORMED_REQUEST: checkTabletLayout elements must be an array");
    elements = elementsRaw as unknown[];
  }
  let overflowingElements = 0;
  for (const item of elements) {
    if (!isRecord(item)) continue;
    const itemWidth = toNumber(item.width);
    const itemX = toNumber(item.x) ?? toNumber(item.left) ?? 0;
    if (itemWidth !== null && width !== null && itemX + itemWidth > width) overflowingElements += 1;
  }
  const issues: string[] = [];
  if (width === null || height === null) issues.push("missing-dimensions");
  if (overflowingElements > 0) issues.push("overflowing-elements");
  let orientation = "unknown";
  if (width !== null && height !== null) orientation = width > height ? "landscape" : width < height ? "portrait" : "square";
  else if (typeof data.orientation === "string") orientation = data.orientation;
  let breakpoint = "unknown";
  if (width !== null) breakpoint = width < 600 ? "mobile" : width <= 1024 ? "tablet" : "desktop";
  else if (typeof data.breakpoint === "string") breakpoint = data.breakpoint;
  const isTablet = breakpoint === "tablet";
  const passed = issues.length === 0 && width !== null && height !== null;
  const tabletLayout: Record<string, unknown> = {
    valid: passed,
    passed: passed,
    isTablet: isTablet,
    width: width,
    height: height,
    orientation: orientation,
    breakpoint: breakpoint,
    elementCount: elements.length,
    overflowingElements: overflowingElements,
    issues: issues,
    checks: {
      hasDimensions: width !== null && height !== null,
      withinTabletRange: isTablet,
      elementCount: elements.length,
      overflowingElements: overflowingElements
    }
  };
  return { tabletLayout: tabletLayout };
}

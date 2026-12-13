export async function executeHandleMorePhone(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("Missing morePhoneRequest");
  }
  const raw = (input as Record<string, unknown>).morePhoneRequest;
  if (raw === undefined || raw === null) {
    fail("Missing morePhoneRequest");
  }
  let request: Record<string, unknown>;
  if (typeof raw === "string") {
    if (!raw.trim()) fail("Malformed morePhoneRequest");
    request = { label: raw.trim() };
  } else if (typeof raw === "object" && !Array.isArray(raw)) {
    request = raw as Record<string, unknown>;
  } else {
    fail("Malformed morePhoneRequest");
  }
  const rawItems = request.items ?? request.menuItems ?? request.actions ?? request.entries;
  if (rawItems !== undefined && !Array.isArray(rawItems)) {
    fail("Malformed morePhoneRequest: items must be an array");
  }
  const items: unknown[] = Array.isArray(rawItems) ? rawItems : [];
  const maxRaw = request.maxVisibleItems ?? request.maxVisible ?? request.maxItems;
  let maxVisible = 4;
  if (typeof request.viewportWidth === "number" && Number.isFinite(request.viewportWidth)) {
    maxVisible = request.viewportWidth < 480 ? 3 : 4;
  }
  if (maxRaw !== undefined) {
    if (typeof maxRaw !== "number" || !Number.isInteger(maxRaw) || maxRaw < 0) {
      fail("Malformed morePhoneRequest: maxVisible must be a non-negative integer");
    }
    maxVisible = maxRaw;
  }
  const visibleItems = items.filter((item) => {
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const obj = item as Record<string, unknown>;
      if (obj.visible === false || obj.hidden === true) return false;
    }
    return true;
  });
  const primaryItems = visibleItems.slice(0, maxVisible);
  const overflowItems = visibleItems.slice(maxVisible);
  const routeRaw = request.currentRoute ?? request.route ?? request.path;
  const morePhoneResponse = {
    status: "handled",
    handled: true,
    platform: typeof request.platform === "string" && request.platform ? request.platform : "phone",
    device: typeof request.device === "string" && request.device ? request.device : "phone",
    route: typeof routeRaw === "string" ? routeRaw : null,
    currentRoute: typeof routeRaw === "string" ? routeRaw : null,
    maxVisible,
    primaryItems,
    visibleItems: primaryItems,
    overflowItems,
    moreItems: overflowItems,
    moreCount: overflowItems.length,
    itemCount: visibleItems.length,
    hasMore: overflowItems.length > 0,
    request,
  };
  return { morePhoneResponse };
}

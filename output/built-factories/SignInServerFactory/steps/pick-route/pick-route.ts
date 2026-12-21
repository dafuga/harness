export async function executePickRoute(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "classified request")) {
    throw Object.assign(new Error("Missing classified request"), { code: "DUPLICATE_AUTHENTICATION_ROUTE" });
  }

  const request = input["classified request"] as Record<string, unknown>;
  if (!request || typeof request !== "object") {
    throw Object.assign(new Error("Invalid classified request"), { code: "DUPLICATE_AUTHENTICATION_ROUTE" });
  }

  const method = request.method;
  const path = request.path;
  const coreRoutes = Array.isArray(request["core routes"]) ? request["core routes"] as Array<Record<string, unknown>> : [];
  const extensionRoutes = Array.isArray(request["extension routes"]) ? request["extension routes"] as Array<Record<string, unknown>> : [];

  const names = new Set<string>();
  for (const route of extensionRoutes) {
    const name = route.name;
    if (typeof name === "string" && names.has(name)) {
      throw Object.assign(new Error("Duplicate authentication route"), { code: "DUPLICATE_AUTHENTICATION_ROUTE" });
    }
    if (typeof name === "string") names.add(name);
  }

  const matches = (route: Record<string, unknown>) => route.method === method && route.path === path;
  const coreMatch = coreRoutes.find(matches);
  const extensionMatch = extensionRoutes.find(matches);
  const selected = coreMatch ?? extensionMatch;

  return { "typed handler intent": selected ? { ...selected } : null };
}
export async function executeChooseOpenBindings(input: Record<string, unknown>, deps: { "ai.call": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const rawOpen = input["open controls"];
  const open: Record<string, unknown> =
    rawOpen !== null && typeof rawOpen === "object" && !Array.isArray(rawOpen)
      ? (rawOpen as Record<string, unknown>)
      : {};
  const controls: unknown[] = Array.isArray(open["controls"]) ? (open["controls"] as unknown[]) : [];
  const actionOffers: unknown[] = Array.isArray(open["actionOffers"]) ? (open["actionOffers"] as unknown[]) : [];
  const fieldOffers: unknown[] = Array.isArray(open["fieldOffers"]) ? (open["fieldOffers"] as unknown[]) : [];
  if (controls.length === 0) {
    return { "proposed bindings": [] };
  }
  const prompt = [
    "For each control pick the one offer whose step really does what the label and name say.",
    "Use actionOffers for an action and fieldOffers for a field.",
    "An offer is named by its position, counted from 0.",
    "Answer null when none clearly fits or more than one fits equally well.",
    "Choose the offer with step view only when the control changes nothing but what the page shows.",
    "Never invent an offer.",
    "Reply with {'proposed bindings': [{id, choice}]}, where choice is a whole number or null.",
  ].join(" ");
  const reply = await deps.model({
    prompt,
    facts: { "open controls": { controls, actionOffers, fieldOffers } },
  });
  if (reply === null || typeof reply !== "object" || Array.isArray(reply) || !Array.isArray((reply as Record<string, unknown>)["proposed bindings"])) {
    const error = new Error("E_MODEL_SCHEMA") as Error & { code: string };
    error.code = "E_MODEL_SCHEMA";
    throw error;
  }
  const proposed = (reply as Record<string, unknown>)["proposed bindings"] as unknown[];
  const byId = new Map<string, Array<Record<string, unknown>>>();
  for (const row of proposed) {
    if (row !== null && typeof row === "object" && !Array.isArray(row)) {
      const record = row as Record<string, unknown>;
      if (typeof record["id"] === "string") {
        const id = record["id"] as string;
        const existing = byId.get(id);
        if (existing) {
          existing.push(record);
        } else {
          byId.set(id, [record]);
        }
      }
    }
  }
  const rows = controls.map((control) => {
    const controlRecord =
      control !== null && typeof control === "object" && !Array.isArray(control)
        ? (control as Record<string, unknown>)
        : {};
    const id = controlRecord["id"] as string;
    const none = { id, factory: null, step: null, port: null };
    const list = controlRecord["kind"] === "action" ? actionOffers : controlRecord["kind"] === "field" ? fieldOffers : [];
    const matches = typeof id === "string" ? byId.get(id) : undefined;
    if (!matches || matches.length !== 1) {
      return none;
    }
    const choice = matches[0]["choice"];
    if (typeof choice !== "number" || !Number.isInteger(choice) || choice < 0 || choice >= list.length) {
      return none;
    }
    const offer = list[choice];
    if (offer === null || typeof offer !== "object" || Array.isArray(offer)) {
      return none;
    }
    const offerRecord = offer as Record<string, unknown>;
    return {
      id,
      factory: offerRecord["factory"] ?? null,
      step: offerRecord["step"] ?? null,
      port: offerRecord["port"] ?? null,
    };
  });
  return { "proposed bindings": rows };
}

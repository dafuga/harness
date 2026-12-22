function makeError(code: string, message: string): Error & { code: string } {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

export async function executeCheckWiring(input: Record<string, unknown>, deps: { "wiring-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const exactBindings = input["exact bindings"];
  if (!exactBindings || typeof exactBindings !== "object" || Array.isArray(exactBindings)) {
    throw makeError("BINDING_MISSING", "No binding for: ");
  }
  const exactObj = exactBindings as Record<string, unknown>;
  const validated = input["validated target name"];
  const pageValue = typeof exactObj["page"] === "string" && (exactObj["page"] as string).length > 0 ? exactObj["page"] : validated;
  if (typeof pageValue !== "string" || pageValue.length === 0 || !Array.isArray(exactObj["bindings"])) {
    throw makeError("BINDING_MISSING", "No binding for: ");
  }
  const page = pageValue as string;
  const exactList = exactObj["bindings"] as unknown[];
  const openControls = input["open controls"];
  if (!openControls || typeof openControls !== "object" || Array.isArray(openControls)) {
    throw makeError("BINDING_MISSING", "No binding for: ");
  }
  const openObj = openControls as Record<string, unknown>;
  if (!Array.isArray(openObj["controls"]) || !Array.isArray(openObj["actionOffers"]) || !Array.isArray(openObj["fieldOffers"])) {
    throw makeError("BINDING_MISSING", "No binding for: ");
  }
  const controls = openObj["controls"] as Record<string, unknown>[];
  const actionOffers = openObj["actionOffers"] as Record<string, unknown>[];
  const fieldOffers = openObj["fieldOffers"] as Record<string, unknown>[];
  const proposedBindings = input["proposed bindings"];
  if (!Array.isArray(proposedBindings)) {
    throw makeError("BINDING_MISSING", "No binding for: ");
  }
  const proposed = proposedBindings as Record<string, unknown>[];
  const missingLabels: string[] = [];
  const chosen: Record<string, unknown>[] = [];
  for (const control of controls) {
    if (!control || typeof control !== "object" || Array.isArray(control)) {
      missingLabels.push("");
      continue;
    }
    const rows = proposed.filter((row) => row && typeof row === "object" && !Array.isArray(row) && row["id"] === control["id"]);
    let chosenRow: Record<string, unknown> | null = null;
    if (rows.length === 1) {
      const row = rows[0];
      if (row["factory"] !== null && row["factory"] !== undefined) {
        const offers = control["kind"] === "action" ? actionOffers : control["kind"] === "field" ? fieldOffers : [];
        const matched = offers.some((offer) => offer && typeof offer === "object" && !Array.isArray(offer) && offer["factory"] === row["factory"] && offer["step"] === row["step"] && offer["port"] === row["port"]);
        if (matched) chosenRow = row;
      }
    }
    if (chosenRow) {
      chosen.push({
        id: control["id"],
        kind: control["kind"],
        selector: control["selector"],
        label: control["label"],
        component: control["component"],
        prop: control["prop"],
        list: control["list"],
        route: null,
        factory: chosenRow["factory"],
        step: chosenRow["step"],
        port: chosenRow["port"],
        module: null,
        moduleSha256: null,
        definitionSha256: null,
        source: "ember",
      });
    } else {
      const label = control["label"];
      missingLabels.push(typeof label === "string" ? label : String(label ?? ""));
    }
  }
  if (missingLabels.length > 0) {
    throw makeError("BINDING_MISSING", "No binding for: " + missingLabels.join(", "));
  }
  const bindings: unknown[] = [...exactList, ...chosen];
  let result: Record<string, unknown>;
  try {
    if (!deps || typeof deps["wiring-files"] !== "function") {
      throw makeError("WIRING_NOT_WRITTEN", "Wiring file was not written.");
    }
    result = await deps["wiring-files"]("write", { page, bindings });
  } catch (e) {
    if (e && typeof e === "object" && (e as { code?: unknown }).code === "WIRING_NOT_WRITTEN") throw e;
    throw makeError("WIRING_NOT_WRITTEN", "Wiring file was not written.");
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw makeError("WIRING_NOT_WRITTEN", "Wiring file was not written.");
  }
  const path = result["path"];
  const resultBindings = result["bindings"];
  if (typeof path !== "string" || path.length === 0 || !Array.isArray(resultBindings) || resultBindings.length !== bindings.length) {
    throw makeError("WIRING_NOT_WRITTEN", "Wiring file was not written.");
  }
  return { "page bindings": resultBindings, "ui-wiring.json": path };
}

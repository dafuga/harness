export async function executeFillTestData(input: Record<string, unknown>, deps: { "ai.call": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  function fail(): Error {
    const e = new Error("E_MODEL_SCHEMA") as Error & { code: string };
    e.code = "E_MODEL_SCHEMA";
    return e;
  }
  function isObj(v: unknown): v is Record<string, unknown> {
    return v !== null && typeof v === "object" && !Array.isArray(v);
  }
  const contents = isObj(input["crop contents"]) ? (input["crop contents"] as Record<string, unknown>) : {};
  const crops = Array.isArray(contents.crops) ? (contents.crops as Array<Record<string, unknown>>) : [];
  const parts = Array.isArray(contents.parts) ? (contents.parts as Array<Record<string, unknown>>) : [];
  const current = Array.isArray(input["current test data"]) ? (input["current test data"] as Array<unknown>) : [];
  const covered = new Set<string>();
  for (const rec of current) {
    if (isObj(rec)) {
      const c = rec.crop;
      if (isObj(c) && typeof c.id === "string") covered.add(c.id);
      else if (typeof c === "string") covered.add(c);
    }
  }
  const open = crops.filter((c) => isObj(c) && typeof c.id === "string" && !covered.has(c.id as string));
  if (open.length === 0) return { "proposed test data": [] };
  const prompt = "for each crop give the props that make the part show exactly this content; use only what the crop shows; use only the listed props, with the right kinds and choices, and give every required one; name in inferred every field the crop cannot show, by its path with dots and * for every row, such as rows.*.id; an inferred text is a short lowercase id, a date or a listed choice, never a person, address, link or key; name in derived every visible text the part makes itself from an inferred field, as {text, from: that field's path}; mock data only.";
  const partOrder: string[] = [];
  const byPart = new Map<string, Array<Record<string, unknown>>>();
  for (const c of open) {
    const p = typeof c.part === "string" ? c.part : String(c.part ?? "");
    if (!byPart.has(p)) { byPart.set(p, []); partOrder.push(p); }
    byPart.get(p)!.push(c);
  }
  const collected = new Map<string, Record<string, unknown>>();
  for (const partName of partOrder) {
    const partCrops = byPart.get(partName)!;
    let part = parts.find((p) => isObj(p) && p.part === partName);
    if (!part) {
      const sha = partCrops[0] && typeof partCrops[0].partSha256 === "string" ? partCrops[0].partSha256 : undefined;
      if (sha) part = parts.find((p) => isObj(p) && p.sha256 === sha);
    }
    const partRec: Record<string, unknown> = part ?? { part: partName, props: [], fixedTexts: [] };
    const allProps = Array.isArray(partRec.props) ? (partRec.props as Array<Record<string, unknown>>) : [];
    const props = allProps.filter((pr) => isObj(pr) && pr.kind !== "action");
    const actionNames = new Set<string>();
    for (const pr of allProps) if (isObj(pr) && pr.kind === "action" && typeof pr.name === "string") actionNames.add(pr.name);
    const facts: Record<string, unknown> = {
      part: { part: partRec.part, props, fixedTexts: partRec.fixedTexts },
      crops: partCrops.map((c) => ({ id: c.id, state: c.state, viewport: c.viewport, fixedTime: c.fixedTime, shows: c.shows }))
    };
    const reply = await deps.model({ prompt, facts });
    const list = isObj(reply) ? reply["proposed test data"] : undefined;
    if (!Array.isArray(list)) throw fail();
    for (const crop of partCrops) {
      const id = crop.id as string;
      const matches = (list as Array<unknown>).filter((r) => isObj(r) && r.crop === id);
      if (matches.length !== 1) throw fail();
      const row = matches[0] as Record<string, unknown>;
      const rawProps = row.props;
      if (!isObj(rawProps)) throw fail();
      const inferred = row.inferred;
      if (!Array.isArray(inferred) || !inferred.every((v) => typeof v === "string")) throw fail();
      let derivedOut: Array<Record<string, unknown>> = [];
      if (row.derived !== undefined) {
        if (!Array.isArray(row.derived)) throw fail();
        for (const d of row.derived as Array<unknown>) {
          if (!isObj(d) || typeof d.text !== "string" || typeof d.from !== "string") throw fail();
        }
        derivedOut = (row.derived as Array<Record<string, unknown>>).map((d) => ({ text: d.text, from: d.from }));
      }
      const cleanProps: Record<string, unknown> = {};
      for (const k of Object.keys(rawProps)) if (!actionNames.has(k)) cleanProps[k] = (rawProps as Record<string, unknown>)[k];
      collected.set(id, { crop: id, props: cleanProps, inferred: [...(inferred as string[])], derived: derivedOut });
    }
  }
  const rows = open.map((c) => collected.get(c.id as string)!);
  return { "proposed test data": rows };
}

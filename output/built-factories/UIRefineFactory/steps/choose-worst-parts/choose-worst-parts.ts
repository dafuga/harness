export async function executeChooseWorstParts(input: Record<string, unknown>, deps: { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const validatedRequest: any = (input as any)?.["validated-request"];
  if (!validatedRequest || typeof validatedRequest !== "object") {
    const err: any = new Error("Missing validated-request");
    err.code = "MISSING_VALIDATED_REQUEST";
    throw err;
  }
  const remainingUsd = validatedRequest.remainingUsd;
  const remainingMs = validatedRequest.remainingMs;
  const makeBrief = (kind: string, parts: any[], tokens: any[], skipped: any[], pictures: any[], tried: any[], reason: any) => ({
    "refine-brief": { kind, parts, tokens, skipped, pictures, tried, reason, remainingUsd, remainingMs },
  });
  const cases: any[] = Array.isArray(validatedRequest?.best?.cases) ? validatedRequest.best.cases : [];
  const history: any[] = Array.isArray(validatedRequest?.history) ? validatedRequest.history : [];
  const isOpen = (c: any) => c && typeof c.match === "number" && c.passed === false && c.error === null && c.dataDiffers === false;
  const openCases: any[] = cases.filter(isOpen);
  if (openCases.length === 0) {
    return makeBrief("style", [], [], [], [], [], "No case is left that edits can help");
  }
  const helped = (r: any) => r && r.kept === true && typeof r.gain === "number" && r.gain >= 0.5;
  const stalled = (part: string) => {
    const rounds = history.filter((r: any) => r && typeof r.round === "number" && r.round >= 1 && Array.isArray(r.parts) && r.parts.includes(part));
    if (rounds.length < 2) return false;
    const lastTwo = rounds.slice(-2);
    return lastTwo.every((r: any) => !helped(r));
  };
  const gapOfCase = (c: any) => (typeof c.target === "number" && typeof c.match === "number" ? c.target - c.match : Number.NEGATIVE_INFINITY);
  const partNamesSet = new Set<string>();
  const partLargestGap = new Map<string, number>();
  const partKinds = new Map<string, Set<string>>();
  for (const c of openCases) {
    const part = String(c.part);
    partNamesSet.add(part);
    const g = gapOfCase(c);
    const prev = partLargestGap.get(part);
    if (prev === undefined || g > prev) partLargestGap.set(part, g);
    if (!partKinds.has(part)) partKinds.set(part, new Set<string>());
    partKinds.get(part)!.add(String(c.kind));
  }
  const sortByGapThenName = (arr: string[]) => [...arr].sort((a, b) => {
    const ga = partLargestGap.get(a) ?? Number.NEGATIVE_INFINITY;
    const gb = partLargestGap.get(b) ?? Number.NEGATIVE_INFINITY;
    if (gb !== ga) return gb - ga;
    return a < b ? -1 : a > b ? 1 : 0;
  });
  const group1 = sortByGapThenName([...partNamesSet].filter((p) => partKinds.get(p)?.has("component") && !stalled(p)));
  const group2 = sortByGapThenName([...partNamesSet].filter((p) => partKinds.get(p)?.has("page") && !stalled(p)));
  const group3 = sortByGapThenName([...partNamesSet]);
  const groups: string[][] = [group1, group2, group3];
  const readingOrder: string[] = [];
  const seenRO = new Set<string>();
  for (const g of groups) {
    for (const n of g) {
      if (!seenRO.has(n)) { seenRO.add(n); readingOrder.push(n); }
    }
  }
  let result: any;
  try {
    result = await deps["style-files"]("read", { worktree: validatedRequest.worktree, parts: readingOrder });
  } catch (_e) {
    return makeBrief("style", [], [], [], [], [], "No editable styles were found for " + readingOrder.join(", "));
  }
  const tokens: any[] = Array.isArray(result?.tokens) ? result.tokens : [];
  const returnedParts: any[] = Array.isArray(result?.parts) ? result.parts : [];
  const byPart = new Map<string, any>();
  for (const e of returnedParts) {
    if (e && typeof e.part === "string" && !byPart.has(e.part)) byPart.set(e.part, e);
  }
  const hasSelectors = (name: string) => {
    const e = byPart.get(name);
    return !!e && Array.isArray(e.selectors) && e.selectors.length >= 1;
  };
  const hasMarkup = (name: string) => {
    const e = byPart.get(name);
    return !!e && Array.isArray(e.markup) && e.markup.length >= 1;
  };
  const isUsable = (name: string, groupIdx: number) => {
    if (!byPart.has(name)) return false;
    if (groupIdx === 2) return hasSelectors(name) || hasMarkup(name);
    return hasSelectors(name);
  };
  let usedIdx = -1;
  let keptNames: string[] = [];
  for (let i = 0; i < groups.length; i++) {
    const usable = groups[i].filter((n) => isUsable(n, i));
    if (usable.length >= 1) { usedIdx = i; keptNames = usable.slice(0, 3); break; }
  }
  if (usedIdx === -1) {
    const skippedAll = readingOrder.filter((n) => !hasSelectors(n));
    return makeBrief("markup", [], tokens, skippedAll, [], [], "No editable styles were found for " + readingOrder.join(", "));
  }
  const kind = usedIdx === 2 ? "markup" : "style";
  const keptSet = new Set(keptNames);
  const parts = keptNames.map((name) => {
    const e = byPart.get(name);
    return {
      part: name,
      files: Array.isArray(e?.files) ? e.files : [],
      selectors: Array.isArray(e?.selectors) ? e.selectors : [],
      declarations: Array.isArray(e?.declarations) ? e.declarations : [],
      markup: usedIdx === 2 ? (Array.isArray(e?.markup) ? e.markup : []) : [],
    };
  });
  const candidates: string[] = [];
  const seenCand = new Set<string>();
  for (let i = 0; i <= usedIdx; i++) {
    for (const n of groups[i]) {
      if (!seenCand.has(n)) { seenCand.add(n); candidates.push(n); }
    }
  }
  const skipped = candidates.filter((n) => !keptSet.has(n) && !hasSelectors(n));
  const pictures = openCases
    .filter((c: any) => keptSet.has(String(c.part)))
    .slice()
    .sort((a: any, b: any) => {
      const ga = gapOfCase(a); const gb = gapOfCase(b);
      if (gb !== ga) return gb - ga;
      const ia = String(a.id); const ib = String(b.id);
      return ia < ib ? -1 : ia > ib ? 1 : 0;
    })
    .slice(0, 4)
    .map((c: any) => ({
      id: c.id,
      part: c.part,
      state: c.state,
      viewport: c.viewport,
      match: c.match,
      target: c.target,
      picture: c.picture,
      difference: c.difference,
      boxes: c.boxes,
    }));
  const triedAll: any[] = [];
  for (const r of history) {
    if (!r || helped(r)) continue;
    if (!Array.isArray(r.parts)) continue;
    if (!r.parts.some((p: any) => keptSet.has(String(p)))) continue;
    if (Array.isArray(r.edits)) triedAll.push(...r.edits);
  }
  const tried = triedAll.slice(-20);
  return makeBrief(kind, parts, tokens, skipped, pictures, tried, null);
}

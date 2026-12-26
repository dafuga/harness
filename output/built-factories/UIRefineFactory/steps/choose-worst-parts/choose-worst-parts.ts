type StyleDeps = { "style-files": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> };
type BriefFields = { parts?: any[]; tokens?: any[]; skipped?: any[]; pictures?: any[]; tried?: any[] };
type Pick = { usedIdx: number; keptNames: string[] };
type BriefContext = { vr: any; groups: string[][]; byPart: Map<string, any>; tokens: any[]; openCases: any[]; history: any[] };

function requireRequest(input: unknown): any {
  const validatedRequest: any = (input as any)?.["validated-request"];
  if (validatedRequest && typeof validatedRequest === "object") return validatedRequest;
  const err: any = new Error("Missing validated-request");
  err.code = "MISSING_VALIDATED_REQUEST";
  throw err;
}

function brief(vr: any, kind: string, fields: BriefFields, reason: any): Record<string, unknown> {
  const { parts = [], tokens = [], skipped = [], pictures = [], tried = [] } = fields;
  return { "refine-brief": { kind, parts, tokens, skipped, pictures, tried, reason, remainingUsd: vr.remainingUsd, remainingMs: vr.remainingMs } };
}

const isOpen = (c: any) => c && typeof c.match === "number" && c.passed === false && c.error === null && c.dataDiffers === false;
const helped = (r: any) => r && r.kept === true && typeof r.gain === "number" && r.gain >= 0.5;
const gapOfCase = (c: any) => (typeof c.target === "number" && typeof c.match === "number" ? c.target - c.match : Number.NEGATIVE_INFINITY);
const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const listOr = (value: any): any[] => (Array.isArray(value) ? value : []);

function stalled(history: any[], part: string): boolean {
  const rounds = history.filter((r: any) => r && typeof r.round === "number" && r.round >= 1 && Array.isArray(r.parts) && r.parts.includes(part));
  if (rounds.length < 2) return false;
  return rounds.slice(-2).every((r: any) => !helped(r));
}

function summarizeParts(openCases: any[]): { gaps: Map<string, number>; kinds: Map<string, Set<string>> } {
  const gaps = new Map<string, number>();
  const kinds = new Map<string, Set<string>>();
  for (const c of openCases) {
    const part = String(c.part);
    const g = gapOfCase(c);
    const prev = gaps.get(part);
    if (prev === undefined || g > prev) gaps.set(part, g);
    if (!kinds.has(part)) kinds.set(part, new Set<string>());
    kinds.get(part)!.add(String(c.kind));
  }
  return { gaps, kinds };
}

function sortByGapThenName(arr: string[], gaps: Map<string, number>): string[] {
  return [...arr].sort((a, b) => {
    const ga = gaps.get(a) ?? Number.NEGATIVE_INFINITY;
    const gb = gaps.get(b) ?? Number.NEGATIVE_INFINITY;
    if (gb !== ga) return gb - ga;
    return compareText(a, b);
  });
}

function partGroups(openCases: any[], history: any[]): string[][] {
  const { gaps, kinds } = summarizeParts(openCases);
  const names = [...kinds.keys()];
  const ofKind = (kind: string) => sortByGapThenName(names.filter((p) => kinds.get(p)?.has(kind) && !stalled(history, p)), gaps);
  return [ofKind("component"), ofKind("page"), sortByGapThenName(names, gaps)];
}

function uniqueFlat(groups: string[][]): string[] {
  return [...new Set(groups.flat())];
}

function indexParts(result: any): Map<string, any> {
  const byPart = new Map<string, any>();
  for (const e of listOr(result?.parts)) {
    if (e && typeof e.part === "string" && !byPart.has(e.part)) byPart.set(e.part, e);
  }
  return byPart;
}

function hasList(byPart: Map<string, any>, name: string, key: string): boolean {
  const e = byPart.get(name);
  return !!e && Array.isArray(e[key]) && e[key].length >= 1;
}

function isUsable(byPart: Map<string, any>, name: string, groupIdx: number): boolean {
  if (!byPart.has(name)) return false;
  if (groupIdx === 2) return hasList(byPart, name, "selectors") || hasList(byPart, name, "markup");
  return hasList(byPart, name, "selectors");
}

function pickGroup(groups: string[][], byPart: Map<string, any>): Pick | null {
  for (let i = 0; i < groups.length; i++) {
    const usable = groups[i].filter((n) => isUsable(byPart, n, i));
    if (usable.length >= 1) return { usedIdx: i, keptNames: usable.slice(0, 3) };
  }
  return null;
}

function partDetail(e: any, name: string, markup: boolean): Record<string, unknown> {
  return { part: name, files: listOr(e?.files), selectors: listOr(e?.selectors), declarations: listOr(e?.declarations), markup: markup ? listOr(e?.markup) : [] };
}

function byGapThenId(a: any, b: any): number {
  const ga = gapOfCase(a);
  const gb = gapOfCase(b);
  if (gb !== ga) return gb - ga;
  return compareText(String(a.id), String(b.id));
}

function pictureList(openCases: any[], keptSet: Set<string>): any[] {
  return openCases
    .filter((c: any) => keptSet.has(String(c.part)))
    .sort(byGapThenId)
    .slice(0, 4)
    .map((c: any) => ({ id: c.id, part: c.part, state: c.state, viewport: c.viewport, match: c.match, target: c.target, picture: c.picture, difference: c.difference, boxes: c.boxes }));
}

function triedEdits(history: any[], keptSet: Set<string>): any[] {
  const triedAll: any[] = [];
  for (const r of history) {
    if (!r || helped(r) || !Array.isArray(r.parts)) continue;
    if (!r.parts.some((p: any) => keptSet.has(String(p)))) continue;
    if (Array.isArray(r.edits)) triedAll.push(...r.edits);
  }
  return triedAll.slice(-20);
}

function finalBrief(ctx: BriefContext, pick: Pick): Record<string, unknown> {
  const markup = pick.usedIdx === 2;
  const keptSet = new Set(pick.keptNames);
  const parts = pick.keptNames.map((name) => partDetail(ctx.byPart.get(name), name, markup));
  const candidates = uniqueFlat(ctx.groups.slice(0, pick.usedIdx + 1));
  const skipped = candidates.filter((n) => !keptSet.has(n) && !hasList(ctx.byPart, n, "selectors"));
  const fields = { parts, tokens: ctx.tokens, skipped, pictures: pictureList(ctx.openCases, keptSet), tried: triedEdits(ctx.history, keptSet) };
  return brief(ctx.vr, markup ? "markup" : "style", fields, null);
}

export async function executeChooseWorstParts(input: Record<string, unknown>, deps: StyleDeps): Promise<Record<string, unknown>> {
  const vr = requireRequest(input);
  const history: any[] = listOr(vr?.history);
  const openCases: any[] = listOr(vr?.best?.cases).filter(isOpen);
  if (openCases.length === 0) return brief(vr, "style", {}, "No case is left that edits can help");
  const groups = partGroups(openCases, history);
  const readingOrder = uniqueFlat(groups);
  const noStyles = "No editable styles were found for " + readingOrder.join(", ");
  let result: any;
  try {
    result = await deps["style-files"]("read", { worktree: vr.worktree, parts: readingOrder });
  } catch (_e) {
    return brief(vr, "style", {}, noStyles);
  }
  const tokens: any[] = listOr(result?.tokens);
  const byPart = indexParts(result);
  const pick = pickGroup(groups, byPart);
  if (pick === null) return brief(vr, "markup", { tokens, skipped: readingOrder.filter((n) => !hasList(byPart, n, "selectors")) }, noStyles);
  return finalBrief({ vr, groups, byPart, tokens, openCases, history }, pick);
}

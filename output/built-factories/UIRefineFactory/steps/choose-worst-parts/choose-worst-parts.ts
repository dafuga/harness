export async function executeChooseWorstParts(input: Record<string, unknown>, deps: { 'style-files': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const vr: any = ((input as any) && (input as any)['validated-request']) || {};
  const remainingUsd = vr.remainingUsd;
  const remainingMs = vr.remainingMs;
  const worktree = vr.worktree;
  const cases: any[] = Array.isArray(vr.best && vr.best.cases) ? vr.best.cases : [];
  const history: any[] = Array.isArray(vr.history) ? vr.history : [];
  const open: any[] = cases.filter((c: any) => typeof c.match === 'number' && c.passed === false && c.error === null && c.dataDiffers === false);
  if (open.length === 0) {
    return { 'refine-brief': { kind: 'style', parts: [], pictures: [], tried: [], reason: 'No case is left that edits can help', remainingUsd, remainingMs } };
  }
  const helped = (r: any) => r && r.kept === true && typeof r.gain === 'number' && r.gain >= 0.5;
  const stalled = (part: string) => {
    const rs = history.filter((r: any) => typeof r.round === 'number' && r.round >= 1 && Array.isArray(r.parts) && r.parts.includes(part));
    if (rs.length < 2) return false;
    const last = rs.slice(-2);
    return last.every((r: any) => !helped(r));
  };
  const gapOf = (c: any) => (typeof c.target === 'number' ? c.target : 0) - (typeof c.match === 'number' ? c.match : 0);
  const orderParts = (list: any[]): string[] => {
    const byPart = new Map<string, number>();
    for (const c of list) {
      const g = gapOf(c);
      const cur = byPart.get(c.part);
      if (cur === undefined || g > cur) byPart.set(c.part, g);
    }
    const names = Array.from(byPart.keys());
    names.sort((a: string, b: string) => {
      const ga = byPart.get(a) as number;
      const gb = byPart.get(b) as number;
      if (gb !== ga) return gb - ga;
      return a < b ? -1 : a > b ? 1 : 0;
    });
    return names.slice(0, 3);
  };
  const compOpen = open.filter((c: any) => c.kind === 'component');
  const pageOpen = open.filter((c: any) => c.kind === 'page');
  const compNames = orderParts(compOpen.filter((c: any) => !stalled(c.part)));
  const pageNames = orderParts(pageOpen.filter((c: any) => !stalled(c.part)));
  let chosen: string[];
  let kind: string;
  if (compNames.length > 0) { chosen = compNames; kind = 'style'; }
  else if (pageNames.length > 0) { chosen = pageNames; kind = 'style'; }
  else { chosen = orderParts(open); kind = 'markup'; }
  const failBrief = () => ({ 'refine-brief': { kind, parts: [], pictures: [], tried: [], reason: 'No editable styles were found for ' + chosen.join(', '), remainingUsd, remainingMs } });
  let reply: any;
  try {
    reply = await deps['style-files']('read', { worktree, parts: chosen });
  } catch (e) {
    return failBrief();
  }
  const returned: any[] = reply && Array.isArray(reply.parts) ? reply.parts : [];
  const keptEntries = returned.filter((e: any) => e && ((Array.isArray(e.selectors) && e.selectors.length > 0) || (kind === 'markup' && Array.isArray(e.markup) && e.markup.length > 0)));
  if (keptEntries.length === 0) return failBrief();
  const partsOut = keptEntries.map((e: any) => ({ part: e.part, files: e.files, selectors: e.selectors, declarations: e.declarations, markup: kind === 'style' ? [] : (Array.isArray(e.markup) ? e.markup : []) }));
  const keptNames = partsOut.map((p: any) => p.part);
  const pictureCases = open.filter((c: any) => keptNames.includes(c.part));
  pictureCases.sort((a: any, b: any) => {
    const d = gapOf(b) - gapOf(a);
    if (d !== 0) return d;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  const pictures = pictureCases.slice(0, 4).map((c: any) => ({ id: c.id, part: c.part, state: c.state, viewport: c.viewport, match: c.match, target: c.target, picture: c.picture, difference: c.difference, boxes: c.boxes }));
  const triedAll: any[] = [];
  for (const r of history) {
    if (!helped(r) && Array.isArray(r.parts) && r.parts.some((p: any) => keptNames.includes(p)) && Array.isArray(r.edits)) {
      for (const ed of r.edits) triedAll.push(ed);
    }
  }
  const tried = triedAll.slice(-20);
  return { 'refine-brief': { kind, parts: partsOut, pictures, tried, reason: null, remainingUsd, remainingMs } };
}

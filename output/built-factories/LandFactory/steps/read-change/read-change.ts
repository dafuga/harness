function fail(code: string): Error { const e = new Error(code) as Error & { code: string }; e.code = code; return e; }
function isHex40(v: unknown): boolean { return typeof v === 'string' && /^[0-9a-f]{40}$/.test(v); }
function asRecord(v: unknown): Record<string, unknown> | null { return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null; }
export async function executeReadChange(input: Record<string, unknown>, deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; github: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const raw: Record<string, unknown> = asRecord(input) ?? {};
  const nested = asRecord(raw['validated-request']) ?? asRecord(raw['validatedRequest']) ?? asRecord(raw['validated_request']) ?? asRecord(raw['request']);
  const req: Record<string, unknown> = nested ?? raw;
  const mode = typeof req['mode'] === 'string' ? (req['mode'] as string) : '';
  if (mode !== 'land' && mode !== 'direct' && mode !== 'sweep') throw fail('CHANGE_UNREADABLE');
  const prRaw = req['pr'] ?? req['prNumber'] ?? req['pr_number'] ?? req['number'] ?? null;
  let pr: unknown = null;
  if (typeof prRaw === 'number') pr = prRaw;
  else if (typeof prRaw === 'string' && prRaw.trim() !== '') { const n = Number(prRaw); pr = Number.isFinite(n) ? n : prRaw; }
  else if (prRaw !== null && prRaw !== undefined) pr = prRaw;
  const batchRaw = req['batchBranch'] ?? req['batch_branch'] ?? null;
  const batchBranch: unknown = typeof batchRaw === 'string' ? batchRaw : (batchRaw ?? null);
  if ((mode === 'direct' || mode === 'sweep') && (typeof batchBranch !== 'string' || batchBranch === '')) throw fail('CHANGE_UNREADABLE');
  if (mode !== 'sweep' && pr === null) throw fail('CHANGE_UNREADABLE');
  let gh: Record<string, unknown>;
  try { gh = await deps.github('read', { query: 'change', mode, pr, batchBranch }); } catch { throw fail('CHANGE_UNREADABLE'); }
  if (!gh || typeof gh !== 'object') throw fail('CHANGE_UNREADABLE');
  const pullsRaw = gh['pulls'];
  if (!Array.isArray(pullsRaw)) throw fail('CHANGE_UNREADABLE');
  const pulls = pullsRaw as Array<Record<string, unknown>>;
  let pull: Record<string, unknown> | null = null;
  if (mode !== 'sweep') {
    if (pulls.length !== 1) throw fail('CHANGE_NOT_LANDABLE');
    const p = asRecord(pulls[0]);
    if (!p) throw fail('CHANGE_NOT_LANDABLE');
    pull = p;
    if (p['number'] !== pr) throw fail('CHANGE_NOT_LANDABLE');
    if (p['state'] !== 'OPEN') throw fail('CHANGE_NOT_LANDABLE');
    if (p['isDraft']) throw fail('CHANGE_NOT_LANDABLE');
    if (p['isFork']) throw fail('CHANGE_NOT_LANDABLE');
    const expectedBase = mode === 'land' ? 'main' : batchBranch;
    if (p['baseBranch'] !== expectedBase) throw fail('CHANGE_NOT_LANDABLE');
  }
  const gitBaseBranch = mode === 'direct' ? batchBranch : 'main';
  const gitHeadBranch = mode === 'sweep' ? batchBranch : (pull ? pull['headBranch'] : batchBranch);
  const gitHeadCommit = mode === 'sweep' ? null : (pull ? (pull['headCommit'] ?? null) : null);
  let gitRes: Record<string, unknown>;
  try { gitRes = await deps.git('read', { query: 'prepare', baseBranch: gitBaseBranch, headBranch: gitHeadBranch, pr, headCommit: gitHeadCommit }); } catch { throw fail('CHANGE_UNREADABLE'); }
  if (!gitRes || typeof gitRes !== 'object') throw fail('CHANGE_UNREADABLE');
  const baseCommit = gitRes['baseCommit'];
  const sourceCommit = gitRes['sourceCommit'];
  const headCommit = gitRes['headCommit'];
  const files = gitRes['files'];
  if (!isHex40(headCommit) || !isHex40(baseCommit) || !isHex40(sourceCommit)) throw fail('CHANGE_UNREADABLE');
  if (!Array.isArray(files)) throw fail('CHANGE_UNREADABLE');
  const title = mode === 'sweep' ? 'Sweep ' + String(batchBranch) : (pull ? pull['title'] : 'Sweep ' + String(batchBranch));
  const outPulls = pulls.map((p) => { const r = asRecord(p) ?? {}; return { number: r['number'], files: r['files'] }; });
  return { change: { mode, pr, title, baseBranch: gitBaseBranch, headBranch: gitHeadBranch, baseCommit, sourceCommit, headCommit, rebased: gitRes['rebased'], worktree: gitRes['worktree'], files, pulls: outPulls } };
}

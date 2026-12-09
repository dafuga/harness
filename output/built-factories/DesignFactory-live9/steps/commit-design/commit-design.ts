const ALLOWED = ['factory.json', 'sheet.png'];

function fail(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}

function entryPath(entry: unknown): string | null {
  if (typeof entry === 'string') {
    return entry.trim();
  }
  if (entry && typeof entry === 'object') {
    const e = entry as Record<string, unknown>;
    for (const k of ['path', 'file', 'name']) {
      if (typeof e[k] === 'string') return (e[k] as string).trim();
    }
  }
  return null;
}

function normalizeStaged(result: Record<string, unknown> | undefined | null): string[] {
  if (!result || typeof result !== 'object') return [];
  let raw: unknown = undefined;
  for (const k of ['staged', 'files', 'paths', 'stagedFiles', 'entries']) {
    if (result[k] !== undefined && result[k] !== null) {
      raw = result[k];
      break;
    }
  }
  if (typeof raw === 'string') {
    raw = raw.split('\n');
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const p = entryPath(item);
    if (p) out.push(p.replace(/^\.\//, ''));
  }
  return out;
}

function present(v: unknown): boolean {
  if (v === undefined || v === null) return false;
  if (typeof v === 'string' && v.trim() === '') return false;
  return true;
}

export async function executeCommitDesign(
  input: Record<string, unknown>,
  deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const data = input ?? {};
  for (const name of ALLOWED) {
    if (!present(data[name])) {
      throw fail('E_COMMIT_FAILED', 'Missing required input: ' + name);
    }
  }

  let readResult: Record<string, unknown> | undefined;
  try {
    readResult = await deps.git('read', { what: 'staged' });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'E_UNRELATED_STAGED') throw e;
    throw fail('E_COMMIT_FAILED', 'Unable to read staged files');
  }

  const staged = normalizeStaged(readResult);
  const unrelated = staged.filter((p) => !ALLOWED.includes(p));
  if (unrelated.length > 0) {
    throw fail('E_UNRELATED_STAGED', 'Unrelated files are staged: ' + unrelated.join(', '));
  }

  let commitResult: Record<string, unknown> | undefined;
  try {
    commitResult = await deps.git('commit', {
      paths: [...ALLOWED],
      message: 'Add design: factory.json and sheet.png',
    });
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'E_UNRELATED_STAGED') throw e;
    throw fail('E_COMMIT_FAILED', 'git commit failed');
  }

  const r = (commitResult && typeof commitResult === 'object' ? commitResult : {}) as Record<string, unknown>;
  let commit: unknown = r.commit ?? r.sha ?? r.hash ?? r.id ?? r.oid ?? r.commitId ?? r.commitHash;
  if (!present(commit)) {
    for (const v of Object.values(r)) {
      if (typeof v === 'string' && v.trim() !== '') {
        commit = v;
        break;
      }
    }
  }
  if (!present(commit)) {
    if (typeof commitResult === 'string' && (commitResult as string).trim() !== '') {
      commit = commitResult;
    } else {
      commit = 'committed';
    }
  }
  return { commit };
}

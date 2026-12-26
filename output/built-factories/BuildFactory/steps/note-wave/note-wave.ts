export async function executeNoteWave(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  const { landed, receipt, landedStatus } = readWave(input);
  const wave = waveDetails(landed);
  if (!deps || typeof deps.fs !== 'function') fail('INVALID_REQUEST', 'fs adapter is missing');
  const base = tryObject(receipt.data) || tryObject(receipt.receipt) || tryObject(receipt.content) || receipt;
  const buildJsonPath =
    asString(receipt.path) ||
    asString(base.path) ||
    asString(receipt.buildJsonPath) ||
    asString(receipt.receiptPath) ||
    asString(receipt.filePath) ||
    asString(receipt.file) ||
    'build.json';
  const entry = waveEntry(wave, landedStatus, landed);
  const updated = updateReceipt(base, entry, wave, buildJsonPath);
  const content = JSON.stringify(updated, null, 2);
  let reply: Fields;
  try {
    reply = await deps.fs('write-build-json', { path: buildJsonPath, content });
  } catch (err) {
    failWrite(err);
  }
  if (reply && typeof reply === 'object' && reply.ok === false) fail('ITEM_NOT_FOUND', 'fs:write-build-json reported failure');
  const returnedPath = reply && typeof reply === 'object' ? asString(reply.path) || buildJsonPath : buildJsonPath;
  return notedWave(wave, landed, returnedPath, updated);
}

type Fields = Record<string, unknown>;
const allowed = ['INVALID_REQUEST', 'ITEM_NOT_FOUND', 'CAP_EXCEEDED', 'MODULE_UNIT_TESTS_FAILED', 'TEST_FACTORY_FAILED'];
function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = allowed.includes(code) ? code : 'INVALID_REQUEST';
  throw e;
}
const asString = (v: unknown): string | undefined => (typeof v === 'string' && v.length > 0 ? v : undefined);
const asList = (v: unknown): string[] => {
  const out: string[] = [];
  if (Array.isArray(v)) {
    for (const x of v) if (typeof x === 'string') out.push(x);
  } else if (typeof v === 'string' && v.length > 0) out.push(v);
  return out;
};
const tryObject = (v: unknown): Record<string, unknown> | undefined => {
  if (v !== null && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  if (typeof v === 'string' && v.trim().length > 0) {
    try {
      const p: unknown = JSON.parse(v.trim());
      if (p !== null && typeof p === 'object' && !Array.isArray(p)) return p as Record<string, unknown>;
    } catch {
      return undefined;
    }
  }
  return undefined;
};
const asObject = (v: unknown, field: string): Record<string, unknown> => {
  const o = tryObject(v);
  if (!o) fail('INVALID_REQUEST', field + ' is missing or must be an object');
  return o as Record<string, unknown>;
};

function readWave(input: Fields) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_REQUEST', 'input is missing');
  const landedRaw = input['landed-wave-parts'];
  const receiptRaw = input['build-receipt'];
  if (landedRaw === undefined || landedRaw === null) fail('INVALID_REQUEST', 'landed-wave-parts is missing');
  if (receiptRaw === undefined || receiptRaw === null) fail('INVALID_REQUEST', 'build-receipt is missing');
  const landed = asObject(landedRaw, 'landed-wave-parts');
  const receipt = asObject(receiptRaw, 'build-receipt');
  if (landed.ok === false) fail('INVALID_REQUEST', 'landed-wave-parts reports failure');
  if (landed.passed === false) fail('MODULE_UNIT_TESTS_FAILED', 'landed wave did not pass');
  const landedStatus = asString(landed.status);
  if (landedStatus === 'failed' || landedStatus === 'error') fail('INVALID_REQUEST', 'landed wave failed');
  return { landed, receipt, landedStatus };
}

function waveDetails(landed: Fields) {
  const waveId = asString(landed.waveId);
  const contractId = asString(landed.contractId);
  const part = asString(landed.part);
  const branch = asString(landed.branch);
  const commit = asString(landed.commit);
  const message = asString(landed.message);
  const landedPath = asString(landed.path);
  let paths = asList(landed.paths);
  if (paths.length === 0 && landedPath) paths = [landedPath];
  if (!waveId && !contractId && !part) fail('INVALID_REQUEST', 'landed-wave-parts must include waveId, contractId, or part');
  return { waveId, contractId, part, branch, commit, message, landedPath, paths };
}

type Wave = ReturnType<typeof waveDetails>;

function waveEntry(wave: Wave, landedStatus: string | undefined, landed: Fields) {
  const { waveId, contractId, part, branch, commit, message, landedPath, paths } = wave;
  const entry: Record<string, unknown> = {};
  if (waveId) entry.waveId = waveId;
  if (contractId) entry.contractId = contractId;
  if (part) entry.part = part;
  if (branch) entry.branch = branch;
  entry.paths = paths;
  if (landedPath) entry.path = landedPath;
  if (commit) entry.commit = commit;
  if (message) entry.message = message;
  entry.status = landedStatus || 'landed';
  entry.passed = typeof landed.passed === 'boolean' ? landed.passed : true;
  entry.noted = true;
  return entry;
}

function mergeEntry(list: unknown, entry: Fields, wave: Wave) {
  const { contractId, waveId, part } = wave;
  const sameEntry = (v: unknown): boolean => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
    const e = v as Record<string, unknown>;
    if (contractId && e.contractId === contractId) return true;
    if (waveId && part && e.waveId === waveId && e.part === part && e.contractId === undefined) return true;
    return false;
  };
  const out: unknown[] = Array.isArray(list) ? [...list] : [];
  if (!out.some(sameEntry)) out.push(entry);
  else {
    for (let i = 0; i < out.length; i++) if (sameEntry(out[i])) out[i] = entry;
  }
  return out;
}

function updateReceipt(base: Fields, entry: Fields, wave: Wave, buildJsonPath: string) {
  const { waveId, contractId, part, branch, commit } = wave;
  const updated: Record<string, unknown> = { ...base };
  updated.landedWaves = mergeEntry(updated.landedWaves, entry, wave);
  if (Array.isArray(updated.waves)) updated.waves = mergeEntry(updated.waves, entry, wave);
  if (Array.isArray(updated.completedWaves)) updated.completedWaves = mergeEntry(updated.completedWaves, entry, wave);
  updated.lastLandedWave = entry;
  if (!asString(updated.status)) updated.status = 'in-progress';
  if (!asString(updated.path)) updated.path = buildJsonPath;
  if (waveId) updated.waveId = waveId;
  if (contractId) updated.contractId = contractId;
  if (part) updated.part = part;
  if (branch) updated.branch = branch;
  if (commit) updated.commit = commit;
  return updated;
}

function failWrite(err: unknown): never {
  let codeToThrow = 'ITEM_NOT_FOUND';
  let msg = 'fs:write-build-json failed';
  if (err instanceof Error) msg = err.message || msg;
  else if (typeof err === 'string') msg = err;
  const c = err && typeof err === 'object' ? (err as Error & { code?: unknown }).code : undefined;
  if (typeof c === 'string' && allowed.includes(c)) codeToThrow = c;
  else {
    for (const a of allowed)
      if (msg === a || msg.includes(a)) {
        codeToThrow = a;
        break;
      }
  }
  fail(codeToThrow, msg);
}

function notedWave(wave: Wave, landed: Fields, returnedPath: string, updated: Fields) {
  const { waveId, contractId, part, branch, commit, message, landedPath, paths } = wave;
  return {
    'noted-wave': {
      ok: true,
      status: 'noted',
      noted: true,
      passed: typeof landed.passed === 'boolean' ? landed.passed : true,
      part: part || null,
      contractId: contractId || null,
      waveId: waveId || null,
      branch: branch || null,
      paths,
      path: landedPath || paths[0] || null,
      landedPath: landedPath || null,
      buildJsonPath: returnedPath,
      receiptPath: returnedPath,
      commit: commit || null,
      message: message || null,
      receipt: updated,
    },
  };
}

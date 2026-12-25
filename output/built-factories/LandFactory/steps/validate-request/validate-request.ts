export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const invalid = (): never => {
    const error = new Error('Invalid request') as Error & { code: string };
    error.code = 'INVALID_REQUEST';
    throw error;
  };
  const authorizationRequired = (): never => {
    const error = new Error('Authorization required') as Error & { code: string };
    error.code = 'AUTHORIZATION_REQUIRED';
    throw error;
  };

  const mode = input.mode;
  if (mode !== 'land' && mode !== 'direct' && mode !== 'sweep') invalid();

  let pr: number | null = null;
  if (input.pr !== undefined) {
    const value = input.pr;
    let digits: string;
    if (typeof value === 'number') {
      if (!Number.isInteger(value) || value < 1 || value > 9999999999) invalid();
      digits = String(value);
    } else if (typeof value === 'string') {
      const match = /^(?:#)?([1-9][0-9]{0,9})$/.exec(value);
      if (!match) invalid();
      digits = match[1];
    } else invalid();
    pr = Number(digits);
  }
  if (mode === 'sweep' ? pr !== null : pr === null) invalid();

  let batchBranch = input.batchBranch === undefined ? 'hub-finish-batch' : input.batchBranch;
  if (typeof batchBranch !== 'string' || !/^(?!main$|master$|HEAD$|refs\/)[\w][\w.\/-]*$/.test(batchBranch)) invalid();

  let targets: string[] = [];
  if (input.targets !== undefined) {
    if (!Array.isArray(input.targets) || input.targets.some((target) => typeof target !== 'string' || target.length === 0)) invalid();
    targets = [...new Set(input.targets as string[])];
  }

  let item: string | null = null;
  if (input.item !== undefined) {
    if (typeof input.item !== 'string') invalid();
    item = input.item.trim() || null;
  }
  let by: string | null = null;
  if (input.by !== undefined) {
    if (typeof input.by !== 'string') invalid();
    by = input.by.trim() || null;
  }

  let skipReason: string | null = null;
  if (input.skipReason !== undefined) {
    if (typeof input.skipReason !== 'string') invalid();
    skipReason = input.skipReason.trim() || null;
  }

  const booleanDefault = (key: string): boolean => {
    const value = input[key];
    if (value === undefined) return false;
    if (typeof value !== 'boolean') invalid();
    return value;
  };
  const skipTests = booleanDefault('skipTests');
  const acceptTolerances = booleanDefault('acceptTolerances');
  const full = booleanDefault('full');
  const share = input.share === undefined ? 'auto' : input.share;
  if (share !== 'all' && share !== 'local' && share !== 'auto') invalid();
  // Batch and main merges always need results, whoever asks.
  if (skipTests && mode !== 'land') invalid();
  if ((skipTests || acceptTolerances) && by === null) authorizationRequired();
  if (skipTests && skipReason === null) authorizationRequired();

  return { 'validated-request': { mode, pr, batchBranch, targets, item, skipTests, acceptTolerances, by, skipReason, full, share } };
}
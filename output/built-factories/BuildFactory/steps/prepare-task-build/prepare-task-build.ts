export async function executePrepareTaskBuild(
  input: Record<string, unknown>,
  deps: { git: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> },
): Promise<Record<string, unknown>> {
  void deps;
  const { raw, nested } = resolvePlan(input);
  const item = approvedItem(raw, nested);
  const title = pick(raw['title'], nested['title']) || item;
  const kind = pick(raw['kind'], nested['kind']) || 'task';
  const summary = pick(raw['summary'], nested['summary']);
  const fromText = pick(raw['from'], nested['from']) || pick(raw['source'], nested['source']);
  const planPath =
    pick(raw['path'], nested['path']) ||
    pick(raw['planPath'], nested['planPath']) ||
    'plans/' + item + '.plan.json';
  const steps = planSteps(raw, nested);
  const { branch, workspace } = buildPaths(item);
  const { baseRef, repo } = sourceLocation(fromText);
  const plan: Record<string, unknown> = {
    ...nested,
    title,
    item,
    kind,
    summary,
    steps: steps.slice(),
    approved: true,
    from: fromText,
    path: planPath,
  };
  const taskBuild: Record<string, unknown> = {
    item,
    title,
    kind,
    summary,
    steps: steps.slice(),
    approved: true,
    branch,
    branchName: branch,
    baseRef,
    from: fromText,
    sourceRef: fromText,
    repo,
    path: planPath,
    planPath,
    workspace,
    workspacePath: workspace,
    status: 'prepared',
    ready: true,
    plan,
  };
  return { 'task-build': taskBuild };
}

const coded = (code: string, message: string) => {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
};
const pick = (a: unknown, b: unknown) => {
  if (typeof a === 'string' && a.trim()) {
    return a.trim();
  }
  if (typeof b === 'string' && b.trim()) {
    return b.trim();
  }
  return '';
};

function resolvePlan(input: Record<string, unknown>) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw coded('INVALID_REQUEST', 'input is missing');
  }
  let rawUnknown: unknown = input['resolved-plan'];
  if (rawUnknown === undefined) {
    rawUnknown = input['resolvedPlan'];
  }
  if (rawUnknown === undefined) {
    rawUnknown = input['resolved_plan'];
  }
  if (
    rawUnknown === undefined &&
    (typeof input['item'] === 'string' ||
      typeof input['title'] === 'string' ||
      (input['plan'] !== undefined && input['plan'] !== null && typeof input['plan'] === 'object'))
  ) {
    rawUnknown = input;
  }
  if (
    rawUnknown === undefined ||
    rawUnknown === null ||
    typeof rawUnknown !== 'object' ||
    Array.isArray(rawUnknown)
  ) {
    throw coded('INVALID_REQUEST', 'resolved-plan is missing or invalid');
  }
  const raw = rawUnknown as Record<string, unknown>;
  const nestedUnknown = raw['plan'];
  const nested: Record<string, unknown> =
    nestedUnknown !== undefined &&
    nestedUnknown !== null &&
    typeof nestedUnknown === 'object' &&
    !Array.isArray(nestedUnknown)
      ? (nestedUnknown as Record<string, unknown>)
      : {};
  return { raw, nested };
}

function approvedItem(raw: Record<string, unknown>, nested: Record<string, unknown>) {
  let item = pick(raw['item'], nested['item']);
  if (!item && typeof raw['item'] === 'number') {
    item = String(raw['item']);
  }
  if (!item && typeof nested['item'] === 'number') {
    item = String(nested['item']);
  }
  if (!item) {
    throw coded('ITEM_NOT_FOUND', 'resolved-plan item is missing');
  }
  const approvedRaw = raw['approved'] !== undefined ? raw['approved'] : nested['approved'];
  if (approvedRaw === false) {
    throw coded('INVALID_REQUEST', 'resolved-plan is not approved');
  }
  return item;
}

function planSteps(raw: Record<string, unknown>, nested: Record<string, unknown>) {
  const stepsSource = Array.isArray(raw['steps'])
    ? raw['steps']
    : Array.isArray(nested['steps'])
      ? nested['steps']
      : [];
  const steps: string[] = [];
  for (const entry of stepsSource) {
    if (typeof entry === 'string' && entry.trim()) {
      steps.push(entry.trim());
    } else if (typeof entry === 'number') {
      steps.push(String(entry));
    }
  }
  if (steps.length > 1000) {
    throw coded('CAP_EXCEEDED', 'resolved-plan steps exceed cap');
  }
  return steps;
}

function sourceLocation(fromText: string) {
  let baseRef = 'main';
  let repo = '';
  if (fromText) {
    const atIndex = fromText.lastIndexOf('@');
    if (atIndex > 0 && atIndex < fromText.length - 1) {
      baseRef = fromText.slice(atIndex + 1);
    }
    repo = atIndex > 0 ? fromText.slice(0, atIndex) : fromText;
    if (repo.startsWith('repo:')) {
      repo = repo.slice(5);
    }
  }
  return { baseRef, repo };
}

function buildPaths(item: string) {
  const cleanItem = item
    .trim()
    .split(/\s+/)
    .filter((part) => part.length > 0)
    .join('-')
    .replace(/^\/+/, '');
  const branch = 'build/' + cleanItem;
  const workspace = 'workspaces/' + cleanItem;
  return { branch, workspace };
}

function failWith(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function readRun(input: Record<string, unknown>) {
  if (!isRecord(input)) {
    failWith('INVALID_REQUEST', 'input must be an object');
  }
  const selfCheckReport = input['self-check-report'];
  const renderedArtboards = input['rendered-artboards'];
  const revisedArtboards = input['revised-artboards'];
  const revisedHtml = input['revised-html'];
  if (selfCheckReport === undefined || selfCheckReport === null) {
    failWith('INVALID_REQUEST', 'self-check-report is missing');
  }
  if (renderedArtboards === undefined || renderedArtboards === null) {
    failWith('INVALID_REQUEST', 'rendered-artboards is missing');
  }
  if (revisedArtboards === undefined || revisedArtboards === null) {
    failWith('INVALID_REQUEST', 'revised-artboards is missing');
  }
  if (revisedHtml === undefined || revisedHtml === null) {
    failWith('INVALID_REQUEST', 'revised-html is missing');
  }
  if (!isRecord(selfCheckReport)) {
    failWith('INVALID_REQUEST', 'self-check-report must be an object');
  }
  if (!Array.isArray(renderedArtboards)) {
    failWith('INVALID_REQUEST', 'rendered-artboards must be an array');
  }
  if (!Array.isArray(revisedArtboards)) {
    failWith('INVALID_REQUEST', 'revised-artboards must be an array');
  }
  if (typeof revisedHtml !== 'string' || revisedHtml.trim().length === 0) {
    failWith('INVALID_REQUEST', 'revised-html must be a non-empty string');
  }
  if (renderedArtboards.length === 0) {
    failWith('INVALID_REQUEST', 'rendered-artboards must not be empty');
  }
  if (!revisedHtml.includes('<')) {
    failWith('INVALID_REQUEST', 'revised-html must contain markup');
  }
  for (const entry of renderedArtboards) {
    if (!isRecord(entry)) {
      failWith('INVALID_REQUEST', 'rendered-artboards entries must be objects');
    }
  }
  for (const entry of revisedArtboards) {
    if (!isRecord(entry)) {
      failWith('INVALID_REQUEST', 'revised-artboards entries must be objects');
    }
  }
  validateReport(selfCheckReport);
  return { selfCheckReport, renderedArtboards, revisedArtboards, revisedHtml };
}

function validateReport(selfCheckReport: Record<string, unknown>) {
  const statusRaw = selfCheckReport['status'];
  const passedRaw = selfCheckReport['passed'];
  const cleanRaw = selfCheckReport['clean'];
  if (statusRaw !== undefined && typeof statusRaw !== 'string') {
    failWith('INVALID_REQUEST', 'self-check-report status must be a string');
  }
  if (passedRaw !== undefined && typeof passedRaw !== 'boolean') {
    failWith('INVALID_REQUEST', 'self-check-report passed must be a boolean');
  }
  if (cleanRaw !== undefined && typeof cleanRaw !== 'boolean') {
    failWith('INVALID_REQUEST', 'self-check-report clean must be a boolean');
  }
  if (typeof statusRaw !== 'string' && typeof passedRaw !== 'boolean' && typeof cleanRaw !== 'boolean') {
    failWith('INVALID_REQUEST', 'self-check-report does not state a clean result');
  }
  if (typeof statusRaw === 'string' && statusRaw.trim().toLowerCase() !== 'clean') {
    failWith('SELF_CHECK_NOT_CLEAN', 'self-check-report status is not clean');
  }
  if (passedRaw === false || cleanRaw === false) {
    failWith('SELF_CHECK_NOT_CLEAN', 'self-check-report did not pass');
  }
  const issueList = selfCheckReport['issues'];
  if (Array.isArray(issueList) && issueList.length > 0) {
    failWith('SELF_CHECK_NOT_CLEAN', 'self-check-report lists issues');
  }
  const structuralList = selfCheckReport['structural-problems'];
  if (Array.isArray(structuralList) && structuralList.length > 0) {
    failWith('SELF_CHECK_NOT_CLEAN', 'self-check-report lists structural problems');
  }
  const reportArtboards = selfCheckReport['artboards'];
  if (Array.isArray(reportArtboards)) {
    for (const entry of reportArtboards) {
      if (isRecord(entry)) {
        const entryIssues = entry['issues'];
        if (Array.isArray(entryIssues) && entryIssues.length > 0) {
          failWith('SELF_CHECK_NOT_CLEAN', 'self-check-report artboard lists issues');
        }
      }
    }
  }
}

function canvasFiles(input: Record<string, unknown>, canvas: string, revisedHtml: string) {
  const slug = canvas.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'design';
  const base = 'design/' + slug;
  const files = [{ path: base + '.html', content: revisedHtml }];
  for (const device of ['desktop', 'tablet', 'phone']) {
    const content = input[device + '-html'];
    if (typeof content === 'string' && content.trim()) {
      files.push({ path: base + '-' + device + '.html', content });
    }
  }
  return files;
}

function runSummary(run: ReturnType<typeof readRun>) {
  const { selfCheckReport, renderedArtboards, revisedArtboards, revisedHtml } = run;
  const titles: string[] = [];
  const checksums: string[] = [];
  for (const list of [renderedArtboards, revisedArtboards]) {
    for (const entry of list) {
      if (isRecord(entry)) {
        const title = entry['title'];
        if (typeof title === 'string' && title.trim().length > 0) {
          titles.push(title);
        }
        const checksum = entry['checksum'];
        if (typeof checksum === 'string' && checksum.length > 0) {
          checksums.push(checksum);
        }
      }
    }
  }
  const summaryRaw = selfCheckReport['summary'];
  const summary = typeof summaryRaw === 'string' ? summaryRaw : '';
  const reviewedRaw = selfCheckReport['artboards-reviewed'];
  let reviewedCount = renderedArtboards.length;
  if (typeof reviewedRaw === 'number' && reviewedRaw >= 0) {
    reviewedCount = reviewedRaw;
  }
  const effectiveArtboards = revisedArtboards.length > 0 ? revisedArtboards : renderedArtboards;
  return {
    'artifact': 'run.json',
    'version': 1,
    'status': 'saved',
    'self-check-status': 'clean',
    'persisted-before-external-side-effects': true,
    'summary': summary,
    'artboards-reviewed': reviewedCount,
    'titles': titles,
    'checksums': checksums,
    'counts': {
      'rendered-artboards': renderedArtboards.length,
      'revised-artboards': revisedArtboards.length,
      'effective-artboards': effectiveArtboards.length,
      'total-artboards': renderedArtboards.length + revisedArtboards.length
    },
    'self-check-report': selfCheckReport,
    'rendered-artboards': renderedArtboards,
    'revised-artboards': revisedArtboards,
    'effective-artboards': effectiveArtboards,
    'revised-html': revisedHtml,
    'revised-html-length': revisedHtml.length
  };
}

export async function executeSaveRunJson(
  input: Record<string, unknown>,
  deps?: { fs?: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  const run = readRun(input);
  const summary = runSummary(run);
  const request = isRecord(input['validated-request']) ? input['validated-request'] : input;
  const name = request['canvas-name'];
  const canvas = typeof name === 'string' && name.trim() ? name.trim() : summary.titles[0] || 'design';
  const files = canvasFiles(input, canvas, run.revisedHtml);
  const core = {
    ...summary,
    'page-name': request['page-name'],
    'canvas-name': canvas,
    mock: request.mock === true,
    'artifact-paths': ['run.json', ...files.map(file => file.path)]
  };
  const serialized = JSON.stringify(core);
  if (deps?.fs) {
    for (const file of [{ path: 'run.json', content: JSON.stringify(core, null, 2) }, ...files]) {
      const result = await deps.fs('write', file);
      if (result?.ok !== true) failWith('PUBLISH_FAILED', 'Could not save ' + file.path);
    }
  }
  return { 'run-json': { ...core, serialized } };
}

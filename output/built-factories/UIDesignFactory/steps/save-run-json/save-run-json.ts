function failWith(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
export async function executeSaveRunJson(
  input: Record<string, unknown>,
  deps?: { fs?: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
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
  const core: Record<string, unknown> = {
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
  let serialized = '';
  try {
    serialized = JSON.stringify(core);
  } catch {
    serialized = '';
  }
  const runJson: Record<string, unknown> = { ...core, 'serialized': serialized };
  const fsWriter = deps && typeof deps.fs === 'function' ? deps.fs : undefined;
  if (fsWriter) {
    const rawCanvas = typeof input['canvas-name'] === 'string' && input['canvas-name'].trim() ? input['canvas-name'].trim() : (titles[0] || 'design');
    const canvasSlug = rawCanvas.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'design';
    await fsWriter('write', { path: 'run.json', content: JSON.stringify(core, null, 2) });
    await fsWriter('write', { path: 'design/' + canvasSlug + '.html', content: revisedHtml });
    for (const [key, file] of [['desktop-html', 'desktop.html'], ['tablet-html', 'tablet.html'], ['phone-html', 'phone.html']] as const) {
      const htmlVal = input[key];
      if (typeof htmlVal === 'string' && htmlVal.trim().length > 0) {
        await fsWriter('write', { path: 'design/' + canvasSlug + '-' + file, content: htmlVal });
      }
    }
  }
  return { 'run-json': runJson };
}

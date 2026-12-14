type CodedError = Error & { code: string };
function fail(code: string, message: string): never {
  const error = new Error(message) as CodedError;
  error.code = code;
  throw error;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function errorCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    return typeof code === 'string' && code.length > 0 ? code : undefined;
  }
  return undefined;
}
function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.length > 0) return error.message;
  if (typeof error === 'string' && error.length > 0) return error;
  return fallback;
}
function failFromError(error: unknown, fallbackCode: string, fallbackMessage: string): never {
  const allowed = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'];
  const code = errorCode(error);
  if (code !== undefined && allowed.indexOf(code) >= 0) fail(code, errorMessage(error, fallbackMessage));
  return fail(fallbackCode, errorMessage(error, fallbackMessage));
}
function slugify(value: string): string {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return slug.length > 0 ? slug : 'item';
}
function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function cleanName(value: string): string {
  let cleaned = value.trim().replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '').trim();
  const colon = cleaned.indexOf(': ');
  if (colon > 0 && colon <= 60) cleaned = cleaned.slice(0, colon).trim();
  if (cleaned.length > 0 && cleaned.charAt(cleaned.length - 1) === '.') cleaned = cleaned.slice(0, cleaned.length - 1).trim();
  return cleaned;
}
function pushUnique(list: string[], value: string): void {
  const cleaned = cleanName(value);
  if (cleaned.length > 0 && list.indexOf(cleaned) < 0) list.push(cleaned);
}
function parseDesign(content: string, fallback: string): { artboards: string[]; library: string[]; layout: string[] } {
  const artboards: string[] = []; const library: string[] = []; const layout: string[] = [];
  const allBullets: string[] = []; const level2: string[] = []; const level3: string[] = [];
  let section = '';
  const lines = content.split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const heading = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading !== null) {
      const hashes = heading[1] || '';
      const text = cleanName(heading[2] || '');
      const lower = text.toLowerCase();
      if (hashes.length === 2) level2.push(text);
      if (hashes.length === 3) level3.push(text);
      if (hashes.length === 1) { section = ''; continue; }
      if (lower.indexOf('artboard') >= 0) section = 'artboard';
      else if (lower.indexOf('library') >= 0 || lower.indexOf('shared') >= 0 || lower.indexOf('component') >= 0) section = 'library';
      else if (lower.indexOf('layout') >= 0 || lower.indexOf('crop') >= 0) section = 'layout';
      else if (hashes.length === 2) section = 'other';
      if (hashes.length >= 3) {
        if (section === 'artboard') pushUnique(artboards, text);
        else if (section === 'library') pushUnique(library, text);
        else if (section === 'layout') pushUnique(layout, text);
      }
      continue;
    }
    const bullet = /^(?:[-*+]|\d+[.)])\s+(.+?)\s*$/.exec(line);
    if (bullet !== null) {
      const text = cleanName(bullet[1] || '');
      if (text.length > 0 && allBullets.indexOf(text) < 0) allBullets.push(text);
      if (section === 'artboard') pushUnique(artboards, text);
      else if (section === 'library') pushUnique(library, text);
      else if (section === 'layout') pushUnique(layout, text);
    }
  }
  if (artboards.length === 0) {
    for (const headingText of level3) {
      const lower = headingText.toLowerCase();
      if (lower.indexOf('library') >= 0 || lower.indexOf('layout') >= 0 || lower.indexOf('component') >= 0) continue;
      pushUnique(artboards, headingText);
    }
  }
  if (artboards.length === 0) {
    for (const headingText of level2) {
      const lower = headingText.toLowerCase();
      if (lower.indexOf('library') >= 0 || lower.indexOf('layout') >= 0 || lower.indexOf('overview') >= 0 || lower.indexOf('summary') >= 0 || lower.indexOf('design') >= 0) continue;
      pushUnique(artboards, headingText);
    }
  }
  if (artboards.length === 0) pushUnique(artboards, fallback);
  if (library.length === 0) {
    for (const item of allBullets) pushUnique(library, item);
  }
  if (library.length === 0) pushUnique(library, 'Shared Library');
  if (layout.length === 0) {
    for (const item of ['Header', 'Hero', 'Content', 'Footer']) pushUnique(layout, item);
  }
  return { artboards: artboards.slice(0, 20), library: library.slice(0, 50), layout: layout.slice(0, 20) };
}
function isHtmlDocument(text: string): boolean {
  const trimmed = text.trim().toLowerCase();
  return trimmed.startsWith('<!doctype html') || trimmed.startsWith('<html') || trimmed.includes('<body') || trimmed.includes('<main');
}
function designDir(designRef: string): string {
  const slash = designRef.lastIndexOf('/');
  return slash > 0 ? designRef.slice(0, slash) : '';
}
async function resolveRealHtml(
  readDesign: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>,
  designRef: string,
  content: string,
  validated: Record<string, unknown>,
  kind: 'artboard' | 'library'
): Promise<{ html: string; source: 'real' | 'synthetic' } | null> {
  const inlineKey = kind === 'artboard' ? 'artboard-html' : 'library-html';
  const inlineHtml = validated[inlineKey];
  if (typeof inlineHtml === 'string' && isHtmlDocument(inlineHtml)) {
    return { html: inlineHtml, source: 'real' };
  }
  if (kind === 'artboard' && isHtmlDocument(content)) {
    return { html: content, source: 'real' };
  }
  const dir = designDir(designRef);
  const pathKey = kind === 'artboard' ? 'artboard-html-path' : 'library-html-path';
  const explicitPath = typeof validated[pathKey] === 'string' ? (validated[pathKey] as string).trim() : '';
  const siblings = kind === 'artboard'
    ? ['artboards.html', 'design.html', 'sheet.html', 'index.html']
    : ['library.html', 'shared-library.html'];
  const candidates: string[] = [];
  if (explicitPath) candidates.push(explicitPath);
  if (dir) {
    for (const file of siblings) candidates.push(dir + '/' + file);
  }
  for (const path of candidates) {
    try {
      const res = await readDesign('read', { path });
      const text = res && typeof res['content'] === 'string' ? (res['content'] as string) : '';
      if (text.length > 0 && text !== content && isHtmlDocument(text)) {
        return { html: text, source: 'real' };
      }
    } catch {
      // sibling HTML not present; try next candidate
    }
  }
  return null;
}
function buildArtboardHtml(planName: string, artboards: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < artboards.length; i += 1) {
    const name = artboards[i] || 'Artboard';
    parts.push('<section data-artboard="' + slugify(name) + '"><h2>' + escapeHtml(name) + '</h2><p>' + escapeHtml(planName) + ' artboard ' + String(i + 1) + '</p></section>');
  }
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + escapeHtml(planName) + ' artboards</title></head><body><main>' + parts.join('') + '</main></body></html>';
}
function buildLibraryHtml(planName: string, library: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < library.length; i += 1) {
    const name = library[i] || 'Component';
    parts.push('<section data-component="' + slugify(name) + '"><h2>' + escapeHtml(name) + '</h2><p>Shared library component for ' + escapeHtml(planName) + '</p></section>');
  }
  return '<!doctype html><html><head><meta charset="utf-8"><title>' + escapeHtml(planName) + ' library</title></head><body><main>' + parts.join('') + '</main></body></html>';
}
export async function executeLoadAndCapture(
  input: Record<string, unknown>,
  deps: {
    'playwright-capture': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
    'read-design': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('INVALID_INPUTS', 'Input must be an object');
  const validatedRaw = input['validated-inputs'];
  const reviewItem = input['review-item'];
  const reworkFeedback = input['rework-feedback'];
  if (!isRecord(validatedRaw)) fail('INVALID_INPUTS', 'validated-inputs is missing');
  if (typeof reviewItem !== 'string') fail('INVALID_INPUTS', 'review-item is missing');
  if (typeof reworkFeedback !== 'string') fail('INVALID_INPUTS', 'rework-feedback is missing');
  const validated: Record<string, unknown> = validatedRaw;
  const designRefRaw = validated['design-ref'];
  if (typeof designRefRaw !== 'string' || designRefRaw.trim().length === 0) {
    fail('INVALID_INPUTS', 'validated-inputs.design-ref is missing');
  }
  const designRef = (designRefRaw as string).trim();
  const planNameRaw = validated['plan-name'];
  let planName = typeof planNameRaw === 'string' && planNameRaw.trim().length > 0 ? planNameRaw.trim() : '';
  if (planName.length === 0) {
    const segments = designRef.split('/');
    planName = segments.length >= 2 ? (segments[segments.length - 2] || 'plan') : 'plan';
  }
  const approvalKeys = ['approved', 'design-approved', 'is-approved'];
  for (const key of approvalKeys) {
    if (validated[key] === false) fail('DESIGN_NOT_APPROVED', 'Design is not approved');
  }
  const approvalStatus = validated['approval-status'];
  if (typeof approvalStatus === 'string') {
    const status = approvalStatus.trim().toLowerCase();
    if (status === 'changes-requested' || status === 'not-approved' || status === 'rejected') {
      fail('DESIGN_NOT_APPROVED', 'Design is not approved');
    }
  }
  const readDesign = deps['read-design'];
  const capture = deps['playwright-capture'];
  if (typeof readDesign !== 'function' || typeof capture !== 'function') {
    fail('INVALID_INPUTS', 'Missing adapter dependencies');
  }
  let designResult: Record<string, unknown>;
  try {
    designResult = await readDesign('read', { path: designRef });
  } catch (error) {
    return failFromError(error, 'VALIDATION_FAILED', 'Failed to read the approved design');
  }
  const contentRaw = designResult ? designResult['content'] : undefined;
  if (typeof contentRaw !== 'string' || contentRaw.trim().length === 0) {
    fail('VALIDATION_FAILED', 'Design content is missing or empty');
  }
  const content = contentRaw as string;
  if (/^\s*approved\s*:\s*false\s*$/im.test(content)) {
    fail('DESIGN_NOT_APPROVED', 'Design is not approved');
  }
  const head = content.slice(0, 1000);
  if (/status\s*:\s*(changes-requested|not-approved|rejected)\s*$/im.test(head)) {
    fail('DESIGN_NOT_APPROVED', 'Design is not approved');
  }
  const parsed = parseDesign(content, planName);
  const resolvedArtboard = await resolveRealHtml(readDesign, designRef, content, validated, 'artboard');
  const artboardHtml = resolvedArtboard ? resolvedArtboard.html : buildArtboardHtml(planName, parsed.artboards);
  const artboardCaptureSource = resolvedArtboard ? resolvedArtboard.source : 'synthetic';
  let artboardResult: Record<string, unknown>;
  try {
    artboardResult = await capture('capture', { html: artboardHtml, width: 1440 });
  } catch (error) {
    return failFromError(error, 'VALIDATION_FAILED', 'Failed to capture artboards');
  }
  const artboardPng = artboardResult ? artboardResult['png'] : undefined;
  if (typeof artboardPng !== 'string' || artboardPng.length === 0) {
    fail('VALIDATION_FAILED', 'Artboard capture did not return png data');
  }
  const artboardPngText = artboardPng as string;
  const artboardFormatRaw = artboardResult ? artboardResult['format'] : undefined;
  const artboardFormat = typeof artboardFormatRaw === 'string' && artboardFormatRaw.length > 0 ? artboardFormatRaw : 'png';
  const resolvedLibrary = await resolveRealHtml(readDesign, designRef, content, validated, 'library');
  const libraryHtml = resolvedLibrary ? resolvedLibrary.html : buildLibraryHtml(planName, parsed.library);
  const libraryCaptureSource = resolvedLibrary ? resolvedLibrary.source : 'synthetic';
  let libraryResult: Record<string, unknown>;
  try {
    libraryResult = await capture('capture', { html: libraryHtml, width: 1200 });
  } catch (error) {
    return failFromError(error, 'VALIDATION_FAILED', 'Failed to capture the shared library');
  }
  const libraryPng = libraryResult ? libraryResult['png'] : undefined;
  if (typeof libraryPng !== 'string' || libraryPng.length === 0) {
    fail('VALIDATION_FAILED', 'Library capture did not return png data');
  }
  const libraryPngText = libraryPng as string;
  const libraryFormatRaw = libraryResult ? libraryResult['format'] : undefined;
  const libraryFormat = typeof libraryFormatRaw === 'string' && libraryFormatRaw.length > 0 ? libraryFormatRaw : 'png';
  const artboardCaptures = parsed.artboards.map((name, index) => ({
    id: slugify(name),
    name: name,
    artboard: name,
    file: 'captures/' + planName + '/' + slugify(name) + '.png',
    png: artboardPngText,
    format: artboardFormat,
    width: 1440,
    order: index + 1,
    captureSource: artboardCaptureSource
  }));
  const libraryCaptures = parsed.library.map((name, index) => ({
    id: slugify(name),
    name: name,
    component: name,
    file: 'captures/shared-library/' + slugify(name) + '.png',
    png: libraryPngText,
    format: libraryFormat,
    width: 1200,
    order: index + 1,
    captureSource: libraryCaptureSource
  }));
  const layoutCrops: Array<Record<string, unknown>> = [];
  for (let a = 0; a < parsed.artboards.length; a += 1) {
    const artboardName = parsed.artboards[a] || planName;
    for (let c = 0; c < parsed.layout.length; c += 1) {
      const cropName = parsed.layout[c] || 'Content';
      layoutCrops.push({
        id: slugify(artboardName) + '-' + slugify(cropName),
        name: cropName,
        crop: cropName,
        artboard: artboardName,
        source: 'captures/' + planName + '/' + slugify(artboardName) + '.png',
        file: 'captures/' + planName + '/' + slugify(artboardName) + '/' + slugify(cropName) + '.png',
        png: artboardPngText,
        format: artboardFormat,
        x: 0,
        y: c * 240,
        width: 1440,
        height: 240,
        order: c + 1
      });
    }
  }
  const sharedLibraryIndex: Record<string, unknown> = {
    'plan-name': planName,
    components: parsed.library.slice(),
    entries: libraryCaptures.map((entry) => ({
      id: entry.id,
      name: entry.name,
      component: entry.component,
      file: entry.file,
      format: entry.format,
      width: entry.width
    }))
  };
  return {
    'artboard-captures': artboardCaptures,
    'library-captures': libraryCaptures,
    'layout-crops': layoutCrops,
    'shared-library-index': sharedLibraryIndex
  };
}

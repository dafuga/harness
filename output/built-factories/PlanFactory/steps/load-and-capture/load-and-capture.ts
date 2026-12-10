const ALLOWED_CODES: string[] = ['INVALID_INPUTS', 'DESIGN_NOT_APPROVED', 'VALIDATION_FAILED', 'BUDGET_CAP_REACHED', 'LOCAL_WRITE_FAILED'];
function makeError(code: string, message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  return err;
}
function mapError(err: unknown, fallback: string, message: string): Error {
  let code = '';
  if (typeof err === 'object' && err !== null && 'code' in err) {
    const value = (err as { code: unknown }).code;
    if (typeof value === 'string') code = value;
  }
  if (ALLOWED_CODES.indexOf(code) >= 0) return makeError(code, message);
  return makeError(fallback, message);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim() !== '') return value;
  }
  return undefined;
}
function pickNumber(obj: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && isFinite(value)) return value;
  }
  return undefined;
}
type EntrySpec = { id: string; name: string; width?: number; html?: string };
function normalizeEntries(raw: unknown): EntrySpec[] {
  const out: EntrySpec[] = [];
  if (!Array.isArray(raw)) return out;
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (typeof item === 'string' && item.trim() !== '') { out.push({ id: item, name: item }); }
    else if (isRecord(item)) {
      const id = pickString(item, ['id', 'key', 'name', 'title']);
      if (!id) continue;
      const entry: EntrySpec = { id, name: pickString(item, ['name', 'title', 'label']) || id };
      const width = pickNumber(item, ['width']);
      if (width !== undefined) entry.width = width;
      const html = pickString(item, ['html', 'markup']);
      if (html) entry.html = html;
      out.push(entry);
    }
  }
  return out;
}
function skipSpaces(content: string, start: number): number {
  let p = start;
  while (p < content.length) {
    const c = content.charCodeAt(p);
    if (c === 32 || c === 9 || c === 10 || c === 13) p = p + 1; else break;
  }
  return p;
}
function extractAttrValues(content: string, attr: string): string[] {
  const out: string[] = [];
  const needle = attr + '=';
  let idx = 0;
  while (idx < content.length) {
    const at = content.indexOf(needle, idx);
    if (at < 0) break;
    const p = skipSpaces(content, at + needle.length);
    const code = content.charCodeAt(p);
    if (code !== 39 && code !== 34) { idx = p + 1; continue; }
    const quote = content.charAt(p);
    const end = content.indexOf(quote, p + 1);
    if (end < 0) break;
    const value = content.slice(p + 1, end);
    if (value !== '' && out.indexOf(value) < 0) out.push(value);
    idx = end + 1;
  }
  return out;
}
function extractSegment(content: string, attr: string, id: string): string {
  const needle = attr + '=';
  let idx = 0;
  while (idx < content.length) {
    const at = content.indexOf(needle, idx);
    if (at < 0) return '';
    const p = skipSpaces(content, at + needle.length);
    const code = content.charCodeAt(p);
    if (code !== 39 && code !== 34) { idx = p + 1; continue; }
    const quote = content.charAt(p);
    const end = content.indexOf(quote, p + 1);
    if (end < 0) return '';
    const value = content.slice(p + 1, end);
    if (value === id) {
      const before = content.lastIndexOf('<', at);
      const segStart = before >= 0 ? before : at;
      const next = content.indexOf(needle, end + 1);
      let segEnd = content.length;
      if (next >= 0) { const nextStart = content.lastIndexOf('<', next); if (nextStart > segStart) segEnd = nextStart; }
      return content.slice(segStart, segEnd);
    }
    idx = end + 1;
  }
  return '';
}
function parseJsonRecord(content: string): Record<string, unknown> | null {
  const trimmed = content.trim();
  if (trimmed.charAt(0) !== '{') return null;
  try { const parsed = JSON.parse(trimmed) as unknown; return isRecord(parsed) ? parsed : null; } catch (parseErr) { return null; }
}
export async function executeLoadAndCapture(input: Record<string, unknown>, deps: { 'playwright-capture': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'read-design': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) throw makeError('INVALID_INPUTS', 'Load and capture input must be an object.');
  if (!('validated-inputs' in input) || !('review-item' in input) || !('rework-feedback' in input) || input['rework-feedback'] === undefined) throw makeError('INVALID_INPUTS', 'Missing a required input: validated-inputs, review-item, or rework-feedback.');
  const validatedRaw = input['validated-inputs'];
  const reviewRaw = input['review-item'];
  const rework: unknown = input['rework-feedback'];
  if (!isRecord(validatedRaw)) throw makeError('INVALID_INPUTS', 'validated-inputs must be an object.');
  if (!isRecord(reviewRaw)) throw makeError('INVALID_INPUTS', 'review-item must be an object.');
  if (typeof rework === 'number' || typeof rework === 'boolean') throw makeError('INVALID_INPUTS', 'rework-feedback must be text, structured feedback, or empty.');
  const validated: Record<string, unknown> = validatedRaw;
  const reviewItem: Record<string, unknown> = reviewRaw;
  const reviewId = pickString(reviewItem, ['id', 'reviewId', 'review-id']);
  if (!reviewId) throw makeError('INVALID_INPUTS', 'review-item id is required.');
  let designPath = pickString(validated, ['designPath', 'design-path', 'path', 'designFile', 'filePath', 'file-path']);
  if (!designPath) {
    const nestedKeys = ['design', 'approvedDesign', 'approved-design'];
    for (const nestedKey of nestedKeys) {
      const nested = validated[nestedKey];
      if (isRecord(nested)) { designPath = pickString(nested, ['path', 'designPath', 'design-path', 'filePath']); if (designPath) break; }
    }
  }
  if (!designPath) throw makeError('INVALID_INPUTS', 'validated-inputs must include the approved design path.');
  const approvedRaw: unknown = validated['approved'];
  const approvalStatus = pickString(validated, ['approvalStatus', 'approval-status', 'approvedStatus']);
  const statusRaw = pickString(validated, ['status']);
  const negatives: string[] = ['pending', 'rejected', 'draft', 'not-approved', 'not_approved', 'unapproved', 'denied', 'false', 'needs-rework', 'in-review'];
  if (approvedRaw === false) throw makeError('DESIGN_NOT_APPROVED', 'The design is not approved for capture.');
  if (typeof approvedRaw === 'string' && negatives.indexOf(approvedRaw.toLowerCase()) >= 0) throw makeError('DESIGN_NOT_APPROVED', 'The design is not approved for capture.');
  if (approvalStatus && approvalStatus.toLowerCase() !== 'approved' && approvedRaw !== true) throw makeError('DESIGN_NOT_APPROVED', 'The design is not approved for capture.');
  if (statusRaw && negatives.indexOf(statusRaw.toLowerCase()) >= 0) throw makeError('DESIGN_NOT_APPROVED', 'The design is not approved for capture.');
  const cap = pickNumber(validated, ['budgetCapUsd', 'budget-cap-usd', 'budgetCapUSD', 'budgetCap', 'capUsd', 'maxBudgetUsd']);
  const estimated = pickNumber(validated, ['estimatedCostUsd', 'estimated-cost-usd', 'estimatedCost', 'costEstimateUsd', 'estimatedUsd']);
  if (cap !== undefined && estimated !== undefined && estimated > cap) throw makeError('BUDGET_CAP_REACHED', 'Estimated capture cost exceeds the budget cap.');
  let artboardSpecs = normalizeEntries(validated['artboards']);
  let librarySpecs = normalizeEntries(validated['libraryComponents']);
  if (!librarySpecs.length) librarySpecs = normalizeEntries(validated['library-components']);
  if (!librarySpecs.length && isRecord(validated['library'])) librarySpecs = normalizeEntries(validated['library']['components']);
  if (!librarySpecs.length && isRecord(validated['sharedLibrary'])) librarySpecs = normalizeEntries(validated['sharedLibrary']['components']);
  if (!librarySpecs.length && isRecord(validated['shared-library'])) librarySpecs = normalizeEntries(validated['shared-library']['components']);
  if (!librarySpecs.length) librarySpecs = normalizeEntries(validated['components']);
  if (!librarySpecs.length) librarySpecs = normalizeEntries(validated['library']);
  if (cap !== undefined && estimated === undefined && cap >= 0) { const projected = (artboardSpecs.length + librarySpecs.length) * 0.05; if (projected > cap && artboardSpecs.length + librarySpecs.length > 0) throw makeError('BUDGET_CAP_REACHED', 'Projected capture cost exceeds the budget cap.'); }
  let libraryPath = pickString(validated, ['libraryPath', 'library-path', 'sharedLibraryPath', 'shared-library-path']);
  if (!libraryPath && typeof validated['library'] === 'string') libraryPath = validated['library'] as string;
  if (!libraryPath && isRecord(validated['library'])) libraryPath = pickString(validated['library'], ['path', 'libraryPath', 'library-path']);
  if (!libraryPath && isRecord(validated['sharedLibrary'])) libraryPath = pickString(validated['sharedLibrary'], ['path', 'libraryPath']);
  if (!libraryPath && isRecord(validated['shared-library'])) libraryPath = pickString(validated['shared-library'], ['path', 'libraryPath']);
  const readDesign = deps ? deps['read-design'] : undefined;
  const capturePage = deps ? deps['playwright-capture'] : undefined;
  if (typeof readDesign !== 'function' || typeof capturePage !== 'function') throw makeError('VALIDATION_FAILED', 'Required design and capture dependencies are unavailable.');
  let designReply: Record<string, unknown>;
  try { designReply = await readDesign('read', { path: designPath }); } catch (err) { throw mapError(err, 'VALIDATION_FAILED', 'Failed to read the approved design.'); }
  if (!isRecord(designReply) || typeof designReply['content'] !== 'string' || (designReply['content'] as string).trim() === '') throw makeError('VALIDATION_FAILED', 'Approved design content is missing or empty.');
  const designContent = designReply['content'] as string;
  let libraryContent = designContent;
  if (libraryPath && libraryPath !== designPath) {
    let libraryReply: Record<string, unknown>;
    try { libraryReply = await readDesign('read', { path: libraryPath }); } catch (err) { throw mapError(err, 'VALIDATION_FAILED', 'Failed to read the shared library.'); }
    if (!isRecord(libraryReply) || typeof libraryReply['content'] !== 'string' || (libraryReply['content'] as string).trim() === '') throw makeError('VALIDATION_FAILED', 'Shared library content is missing or empty.');
    libraryContent = libraryReply['content'] as string;
  }
  const parsed = parseJsonRecord(designContent);
  const parsedLibrary = libraryContent !== designContent ? parseJsonRecord(libraryContent) : parsed;
  if (!artboardSpecs.length && parsed && parsed['artboards']) artboardSpecs = normalizeEntries(parsed['artboards']);
  if (!artboardSpecs.length) { const ids = extractAttrValues(designContent, 'data-artboard'); artboardSpecs = ids.map((id) => ({ id, name: id })); }
  if (!artboardSpecs.length) artboardSpecs = [{ id: 'main', name: 'Main' }];
  if (!librarySpecs.length && parsedLibrary) {
    if (parsedLibrary['libraryComponents']) librarySpecs = normalizeEntries(parsedLibrary['libraryComponents']);
    else if (parsedLibrary['components']) librarySpecs = normalizeEntries(parsedLibrary['components']);
    else if (parsedLibrary['library']) librarySpecs = normalizeEntries(parsedLibrary['library']);
  }
  if (!librarySpecs.length) { const ids = extractAttrValues(libraryContent, 'data-component'); librarySpecs = ids.map((id) => ({ id, name: id })); }
  if (!librarySpecs.length) { const ids = extractAttrValues(designContent, 'data-component'); librarySpecs = ids.map((id) => ({ id, name: id })); }
  const captureOne = async (spec: EntrySpec, sourceContent: string, attr: string): Promise<Record<string, unknown>> => {
    const segment = extractSegment(sourceContent, attr, spec.id);
    const html = spec.html ? spec.html : (segment ? segment : sourceContent);
    const request: Record<string, unknown> = { html };
    if (spec.width !== undefined) request['width'] = spec.width;
    let reply: Record<string, unknown>;
    try { reply = await capturePage('capture', request); } catch (err) { throw mapError(err, 'LOCAL_WRITE_FAILED', 'Local capture failed while rendering a page.'); }
    if (!isRecord(reply) || typeof reply['png'] !== 'string' || (reply['png'] as string).trim() === '') throw makeError('LOCAL_WRITE_FAILED', 'Capture did not return image data.');
    const result: Record<string, unknown> = { id: spec.id, name: spec.name, png: reply['png'], format: typeof reply['format'] === 'string' && (reply['format'] as string) !== '' ? reply['format'] : 'png' };
    if (spec.width !== undefined) result['width'] = spec.width;
    return result;
  };
  const artboardCaptures: Record<string, unknown>[] = [];
  for (const spec of artboardSpecs) artboardCaptures.push(await captureOne(spec, designContent, 'data-artboard'));
  const libraryCaptures: Record<string, unknown>[] = [];
  for (const spec of librarySpecs) libraryCaptures.push(await captureOne(spec, libraryContent, 'data-component'));
  const layoutCrops: Record<string, unknown>[] = [];
  const regions = [{ suffix: 'header', y: 0, height: 240 }, { suffix: 'hero', y: 240, height: 480 }, { suffix: 'footer', y: 720, height: 280 }];
  for (const entry of artboardCaptures) {
    const sourceId = entry['id'] as string;
    const width = typeof entry['width'] === 'number' ? (entry['width'] as number) : 1440;
    for (const region of regions) { layoutCrops.push({ id: sourceId + '-' + region.suffix, sourceArtboardId: sourceId, png: entry['png'], format: entry['format'], region: { x: 0, y: region.y, width, height: region.height } }); }
  }
  const components: Record<string, unknown>[] = [];
  for (const entry of libraryCaptures) components.push({ id: entry['id'], name: entry['name'], png: entry['png'], format: entry['format'] });
  let hasReworkFeedback = false;
  if (typeof rework === 'string' && rework.trim() !== '') hasReworkFeedback = true;
  else if (Array.isArray(rework) && rework.length > 0) hasReworkFeedback = true;
  else if (isRecord(rework) && Object.keys(rework).length > 0) hasReworkFeedback = true;
  const sharedLibraryIndex: Record<string, unknown> = { sourcePath: libraryPath ? libraryPath : designPath, reviewItemId: reviewId, hasReworkFeedback, components, count: components.length };
  return { 'artboard-captures': artboardCaptures, 'library-captures': libraryCaptures, 'layout-crops': layoutCrops, 'shared-library-index': sharedLibraryIndex };
}

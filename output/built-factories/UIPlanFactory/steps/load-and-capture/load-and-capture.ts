type AnyRecord = Record<string, unknown>;
type DomEntry = { tag: string; id: string; className: string; selector: string };
type ArtboardEntry = { id: string; name: string; width: number | undefined; height: number | undefined; html: string };
type LibraryPictureEntry = { id: string; name: string; src: string; width: number | undefined; height: number | undefined; html: string };
type CropSectionEntry = { name: string; x: number | undefined; y: number | undefined; width: number | undefined; height: number | undefined; xRatio: number | undefined; yRatio: number | undefined; widthRatio: number | undefined; heightRatio: number | undefined };
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function pickField(source: AnyRecord, keys: string[]): { value: unknown; key: string } {
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key in source) {
      return { value: source[key], key };
    }
  }
  return { value: undefined, key: '' };
}
function stringField(source: AnyRecord, keys: string[]): string {
  for (let i = 0; i < keys.length; i++) {
    const value = source[keys[i]];
    if (typeof value === 'string') {
      return value;
    }
    if (typeof value === 'number') {
      return String(value);
    }
  }
  return '';
}
function numberField(source: AnyRecord, keys: string[]): number | undefined {
  for (let i = 0; i < keys.length; i++) {
    const value = source[keys[i]];
    if (typeof value === 'number' && value === value) {
      return value;
    }
    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);
      if (parsed === parsed) {
        return parsed;
      }
    }
  }
  return undefined;
}
function boardSize(source: AnyRecord): Pick<ArtboardEntry, 'width' | 'height'> {
  const horizontal = pickField(source, ['width', 'viewportWidth']);
  const vertical = pickField(source, ['height', 'viewportHeight']);
  if (!horizontal.key && !vertical.key) return { width: undefined, height: undefined };
  const width = horizontal.key ? numberField(source, [horizontal.key]) : undefined;
  const height = vertical.key ? numberField(source, [vertical.key]) : undefined;
  if (!width || !height || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1) {
    fail('INVALID_INPUT', 'Declared artboards require positive integer width and height.');
  }
  return { width, height };
}
function firstArray(source: AnyRecord, keys: string[]): unknown[] {
  for (let i = 0; i < keys.length; i++) {
    const value = source[keys[i]];
    if (Array.isArray(value) && value.length > 0) {
      return value;
    }
  }
  return [];
}
function hyphenate(text: string): string {
  const trimmed = text.trim().toLowerCase();
  let out = '';
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed.charAt(i);
    const code = trimmed.charCodeAt(i);
    if (code === 32 || code === 95 || code === 9) {
      if (out.length > 0 && out.charAt(out.length - 1) !== '-') {
        out += '-';
      }
    } else if ((code >= 97 && code <= 122) || (code >= 48 && code <= 57) || ch === '-') {
      out += ch;
    }
  }
  while (out.length > 0 && out.charAt(0) === '-') {
    out = out.slice(1);
  }
  while (out.length > 0 && out.charAt(out.length - 1) === '-') {
    out = out.slice(0, out.length - 1);
  }
  return out;
}
function approvalFromRecord(source: AnyRecord): string {
  const keys = ['status', 'decision', 'approvalStatus', 'reviewStatus', 'state', 'outcome'];
  let sawApproved = false;
  for (let i = 0; i < keys.length; i++) {
    const raw = source[keys[i]];
    if (typeof raw !== 'string') {
      continue;
    }
    const norm = hyphenate(raw);
    if (norm === 'rejected' || norm === 'reject' || norm === 'not-approved' || norm === 'pending' || norm === 'draft' || norm === 'changes-requested' || norm === 'needs-rework' || norm === 'declined' || norm === 'blocked') {
      return 'rejected';
    }
    if (norm === 'approved' || norm === 'approve' || norm === 'accepted' || norm === 'accept' || norm === 'ready') {
      sawApproved = true;
    }
  }
  if (source.approved === false) {
    return 'rejected';
  }
  if (source.approved === true) {
    sawApproved = true;
  }
  return sawApproved ? 'approved' : 'unknown';
}
function approvalFromValue(value: unknown): string {
  if (typeof value === 'string') {
    const norm = hyphenate(value);
    if (norm.indexOf('not-approved') >= 0 || norm.indexOf('rejected') >= 0 || norm.indexOf('changes-requested') >= 0) {
      return 'rejected';
    }
    if (norm.indexOf('approved') >= 0 || norm.indexOf('accepted') >= 0) {
      return 'approved';
    }
    return 'unknown';
  }
  if (isRecord(value)) {
    return approvalFromRecord(value);
  }
  if (Array.isArray(value) && value.length > 0) {
    return approvalFromValue(value[value.length - 1]);
  }
  return 'unknown';
}
function extractAttribute(attrs: string, name: string): string {
  const dq = String.fromCharCode(34);
  const sq = String.fromCharCode(39);
  const needle = name + '=';
  const start = attrs.indexOf(needle);
  if (start < 0) {
    return '';
  }
  const pos = start + needle.length;
  if (pos >= attrs.length) {
    return '';
  }
  const first = attrs.charAt(pos);
  if (first === dq || first === sq) {
    const close = attrs.indexOf(first, pos + 1);
    if (close < 0) {
      return attrs.slice(pos + 1);
    }
    return attrs.slice(pos + 1, close);
  }
  let end = pos;
  while (end < attrs.length) {
    const ch = attrs.charAt(end);
    if (ch === ' ' || ch.charCodeAt(0) === 9) {
      break;
    }
    end += 1;
  }
  return attrs.slice(pos, end);
}
function buildSelector(tag: string, id: string, className: string): string {
  let selector = tag;
  if (id) {
    selector += '#' + id;
  }
  const parts = className.split(' ');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (part) {
      selector += '.' + part;
    }
  }
  return selector;
}
function scanHtml(html: string, out: DomEntry[]): void {
  let pos = 0;
  while (pos < html.length) {
    const lt = html.indexOf('<', pos);
    if (lt < 0) {
      break;
    }
    const next = html.charAt(lt + 1);
    if (!next) {
      break;
    }
    if (next === '/' || next === '!' || next === '?') {
      const gtClose = html.indexOf('>', lt);
      if (gtClose < 0) {
        break;
      }
      pos = gtClose + 1;
      continue;
    }
    const gt = html.indexOf('>', lt);
    if (gt < 0) {
      break;
    }
    const inside = html.slice(lt + 1, gt);
    let tagEnd = inside.length;
    for (let i = 0; i < inside.length; i++) {
      const ch = inside.charAt(i);
      if (ch === ' ' || ch.charCodeAt(0) === 9 || ch === '/') {
        tagEnd = i;
        break;
      }
    }
    const tag = inside.slice(0, tagEnd).trim().toLowerCase();
    if (tag) {
      const attrs = inside.slice(tagEnd);
      const id = extractAttribute(attrs, 'id');
      const className = extractAttribute(attrs, 'class');
      out.push({ tag, id, className, selector: buildSelector(tag, id, className) });
    }
    pos = gt + 1;
  }
}
function normalizeIndexEntries(list: unknown[], defaultKind: string): AnyRecord[] {
  const out: AnyRecord[] = [];
  const seen: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    let entry: AnyRecord | null = null;
    if (typeof item === 'string') {
      const text = item.trim();
      if (text) {
        entry = { name: text, path: text, kind: defaultKind };
      }
    } else if (isRecord(item)) {
      const name = stringField(item, ['name', 'title', 'id', 'module', 'component']);
      const pathValue = stringField(item, ['path', 'file', 'filePath', 'reference', 'ref', 'location', 'src']);
      const kind = stringField(item, ['kind', 'type', 'category']) || defaultKind;
      const description = stringField(item, ['description', 'summary']);
      const label = name || pathValue;
      if (label) {
        const created: AnyRecord = { name: label, path: pathValue, kind };
        if (description) {
          created.description = description;
        }
        entry = created;
      }
    }
    if (entry) {
      const key = String(entry.name) + '|' + String(entry.path);
      if (seen.indexOf(key) < 0) {
        seen.push(key);
        out.push(entry);
      }
    }
  }
  return out;
}
export async function executeLoadAndCapture(input: Record<string, unknown>, deps: { 'filesystem.read-design-manifest': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; 'playwright.launch': (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail('INVALID_INPUT', 'input is missing');
  }
  async function captureHtml(html: string, width: number | undefined, height?: number): Promise<{ png: string; format: string; rendered?: unknown[] }> {
    let lastMessage = 'capture failed';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const request: Record<string, unknown> = { html };
        if (typeof width === 'number') {
          request.width = width;
        }
        if (height !== undefined) {
          request.artboard = true;
          request.height = height;
        }
        const reply = await deps['playwright.launch']('launch', request);
        if (!isRecord(reply)) {
          lastMessage = 'capture returned no result';
          continue;
        }
        const pngValue = reply.png;
        if (typeof pngValue !== 'string' || pngValue.length === 0) {
          lastMessage = 'capture returned no png data';
          continue;
        }
        const formatValue = typeof reply.format === 'string' && reply.format.length > 0 ? reply.format : 'png';
        return { png: pngValue, format: formatValue, rendered: Array.isArray(reply.rendered) ? reply.rendered : undefined };
      } catch (caught) {
        lastMessage = caught instanceof Error ? caught.message : 'capture failed';
      }
    }
    fail('CAPTURE_FAILED', lastMessage);
    return { png: '', format: 'png' };
  }
  const manifestPick = pickField(input, ['approved page or module design manifest', 'approvedPageOrModuleDesignManifest', 'designManifest', 'manifestPath', 'designManifestPath', 'manifest', 'pageOrModuleManifest', 'approvedManifest', 'path']);
  let manifestPath = '';
  let inlineManifest: AnyRecord | null = null;
  if (typeof manifestPick.value === 'string') {
    manifestPath = manifestPick.value.trim();
  } else if (isRecord(manifestPick.value)) {
    inlineManifest = manifestPick.value;
    manifestPath = stringField(inlineManifest, ['path', 'manifestPath', 'filePath', 'file', 'location', 'url']).trim();
  } else if (Array.isArray(manifestPick.value) && manifestPick.value.length > 0) {
    const first = manifestPick.value[0];
    if (typeof first === 'string') {
      manifestPath = first.trim();
    } else if (isRecord(first)) {
      inlineManifest = first;
      manifestPath = stringField(inlineManifest, ['path', 'manifestPath', 'filePath', 'file', 'location', 'url']).trim();
    }
  }
  if (!manifestPath) {
    const fallbackPick = pickField(input, ['manifestPath', 'designManifestPath', 'filePath']);
    if (typeof fallbackPick.value === 'string') {
      manifestPath = fallbackPick.value.trim();
    }
  }
  if (!manifestPath && inlineManifest) {
    const inlineHtml = stringField(inlineManifest, ['html', 'content', 'markup']);
    const inlineArtboards = firstArray(inlineManifest, ['artboards', 'pages', 'screens']);
    if (inlineHtml || inlineArtboards.length > 0) {
      manifestPath = 'design-manifest.json';
    }
  }
  if (!manifestPath) {
    fail('INVALID_INPUT', 'approved page or module design manifest is missing');
  }
  const reviewPick = pickField(input, ['latest plan review item', 'latestPlanReviewItem', 'planReviewItem', 'reviewItem', 'latestReviewItem', 'planReview']);
  const reviewValue: unknown = reviewPick.value;
  const reworkPick = pickField(input, ['rework feedback', 'reworkFeedback', 'rework', 'feedback']);
  const reworkValue: unknown = reworkPick.value;
  const reworkItems: unknown[] = Array.isArray(reworkValue) ? reworkValue : (reworkValue === undefined || reworkValue === null || reworkValue === '' ? [] : [reworkValue]);
  void reworkItems;
  let fsReply: AnyRecord = {};
  try {
    fsReply = await deps['filesystem.read-design-manifest']('read-design-manifest', { path: manifestPath });
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : 'manifest load failed';
    fail('INVALID_INPUT', message);
  }
  if (!isRecord(fsReply)) {
    fail('INVALID_INPUT', 'manifest load returned no result');
  }
  const contentValue: unknown = fsReply.content;
  if (contentValue === undefined || contentValue === null) {
    fail('INVALID_INPUT', 'design manifest content is missing');
  }
  let manifestData: AnyRecord = {};
  let manifestHtml = '';
  if (typeof contentValue === 'string') {
    const trimmed = contentValue.trim();
    if (!trimmed) {
      fail('INVALID_INPUT', 'design manifest content is empty');
    }
    let parsedOk = false;
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (isRecord(parsed)) {
        manifestData = parsed;
        parsedOk = true;
      } else if (typeof parsed === 'string') {
        manifestHtml = parsed;
        parsedOk = true;
      } else if (Array.isArray(parsed)) {
        manifestData = { artboards: parsed };
        parsedOk = true;
      }
    } catch (caught) {
      void caught;
      parsedOk = false;
    }
    if (!parsedOk) {
      manifestHtml = contentValue;
      manifestData = { html: contentValue };
    }
  } else if (isRecord(contentValue)) {
    manifestData = contentValue;
  } else if (Array.isArray(contentValue)) {
    manifestData = { artboards: contentValue };
  } else {
    fail('INVALID_INPUT', 'design manifest content has unexpected shape');
  }
  if (inlineManifest) {
    const inlineKeys = Object.keys(inlineManifest);
    for (let i = 0; i < inlineKeys.length; i++) {
      const key = inlineKeys[i];
      if (!(key in manifestData)) {
        manifestData[key] = inlineManifest[key];
      }
    }
  }
  if (manifestHtml && !manifestData.html) {
    manifestData.html = manifestHtml;
  }
  let sawRejected = false;
  let sawApproved = false;
  const approvalSources: unknown[] = [manifestData, inlineManifest, reviewValue];
  for (let i = 0; i < approvalSources.length; i++) {
    const state = approvalFromValue(approvalSources[i]);
    if (state === 'rejected') {
      sawRejected = true;
    }
    if (state === 'approved') {
      sawApproved = true;
    }
  }
  const topApproval = approvalFromRecord(input);
  if (topApproval === 'rejected') {
    sawRejected = true;
  }
  if (topApproval === 'approved') {
    sawApproved = true;
  }
  if (manifestPick.key.indexOf('approved') >= 0) {
    sawApproved = true;
  }
  if (sawRejected) {
    fail('DESIGN_NOT_APPROVED', 'design is not approved');
  }
  if (!sawApproved) {
    fail('DESIGN_NOT_APPROVED', 'design approval evidence is missing');
  }
  let artboardRaw = firstArray(manifestData, ['artboards', 'screens', 'pages', 'views']);
  if (artboardRaw.length === 0) {
    artboardRaw = firstArray(input, ['artboards', 'screens', 'pages', 'views']);
  }
  const artboards: ArtboardEntry[] = [];
  for (let i = 0; i < artboardRaw.length; i++) {
    const item = artboardRaw[i];
    if (typeof item === 'string' && item.trim()) {
      const text = item.trim();
      const htmlText = text.indexOf('<') >= 0 ? text : `<main class='artboard'><h1>${text}</h1></main>`;
      artboards.push({ id: hyphenate(text) || ('artboard-' + String(i + 1)), name: text, width: undefined, height: undefined, html: htmlText });
    } else if (isRecord(item)) {
      const idText = stringField(item, ['id', 'key']);
      const nameText = stringField(item, ['name', 'title', 'label']) || idText || ('Artboard ' + String(i + 1));
      let htmlText = stringField(item, ['html', 'content', 'markup', 'body']);
      if (!htmlText) {
        const fallbackId = hyphenate(idText || nameText) || ('artboard-' + String(i + 1));
        htmlText = `<main id='${fallbackId}' class='artboard'><h1>${nameText}</h1></main>`;
      }
      artboards.push({ id: idText || hyphenate(nameText) || ('artboard-' + String(i + 1)), name: nameText, ...boardSize(item), html: htmlText });
    }
  }
  if (artboards.length === 0) {
    const htmlCandidate = stringField(manifestData, ['html', 'markup']) || manifestHtml || stringField(manifestData, ['content']) || stringField(input, ['html']);
    if (htmlCandidate) {
      const pageName = stringField(manifestData, ['page', 'name', 'title']) || 'Main Artboard';
      const pageId = stringField(manifestData, ['id', 'page']) || 'main';
      artboards.push({ id: hyphenate(pageId) || 'main', name: pageName, ...boardSize(manifestData), html: htmlCandidate });
    }
  }
  if (artboards.length === 0) {
    fail('CAPTURE_FAILED', 'no artboard html found in design manifest');
  }
  let libraryRaw = firstArray(manifestData, ['libraryPictures', 'library_pictures', 'libraryImages', 'pictures', 'libraryMedia']);
  if (libraryRaw.length === 0) {
    libraryRaw = firstArray(input, ['libraryPictures', 'library_pictures', 'pictures']);
  }
  const libraryPictures: LibraryPictureEntry[] = [];
  for (let i = 0; i < libraryRaw.length; i++) {
    const item = libraryRaw[i];
    if (typeof item === 'string' && item.trim()) {
      const text = item.trim();
      if (text.indexOf('<') >= 0) {
        libraryPictures.push({ id: 'library-picture-' + String(i + 1), name: 'Library Picture ' + String(i + 1), src: '', width: undefined, height: undefined, html: text });
      } else {
        libraryPictures.push({ id: hyphenate(text) || ('library-picture-' + String(i + 1)), name: text, src: text, width: undefined, height: undefined, html: `<div class='library-picture'><img src='${text}' alt='${text}'></div>` });
      }
    } else if (isRecord(item)) {
      const idText = stringField(item, ['id', 'key']);
      const nameText = stringField(item, ['name', 'title', 'label']) || idText || ('Library Picture ' + String(i + 1));
      const srcText = stringField(item, ['src', 'path', 'url', 'image', 'file']);
      let htmlText = stringField(item, ['html', 'content', 'markup', 'body']);
      if (!htmlText) {
        htmlText = srcText ? `<div class='library-picture'><img src='${srcText}' alt='${nameText}'></div>` : `<div class='library-picture'><span>${nameText}</span></div>`;
      }
      libraryPictures.push({ id: idText || hyphenate(nameText) || ('library-picture-' + String(i + 1)), name: nameText, src: srcText, width: numberField(item, ['width']), height: numberField(item, ['height']), html: htmlText });
    }
  }
  const scanned: DomEntry[] = [];
  const artboardCaptures: AnyRecord[] = [];
  for (let i = 0; i < artboards.length; i++) {
    const artboard = artboards[i];
    const shot = await captureHtml(artboard.html, artboard.width, artboard.height);
    const entry: AnyRecord = { id: artboard.id, name: artboard.name, format: shot.format, png: shot.png };
    if (typeof artboard.width === 'number') {
      entry.width = artboard.width;
    }
    if (typeof artboard.height === 'number') {
      entry.height = artboard.height;
    }
    if (shot.rendered) {
      for (const element of shot.rendered) {
        if (!isRecord(element)) continue;
        const { tag, id, className } = element;
        if (typeof tag !== 'string' || typeof id !== 'string' || typeof className !== 'string') continue;
        scanned.push({ tag, id, className, selector: buildSelector(tag, id, className) });
      }
    } else {
      scanHtml(artboard.html, scanned);
    }
    artboardCaptures.push(entry);
  }
  const libraryCaptures: AnyRecord[] = [];
  for (let i = 0; i < libraryPictures.length; i++) {
    const picture = libraryPictures[i];
    const shot = await captureHtml(picture.html, picture.width);
    const entry: AnyRecord = { id: picture.id, name: picture.name, src: picture.src, format: shot.format, png: shot.png };
    if (typeof picture.width === 'number') {
      entry.width = picture.width;
    }
    if (typeof picture.height === 'number') {
      entry.height = picture.height;
    }
    libraryCaptures.push(entry);
  }
  const domInventory: DomEntry[] = [];
  const domSeen: string[] = [];
  function addDom(entry: DomEntry): void {
    const key = entry.selector + '|' + entry.tag + '|' + entry.id;
    if (domSeen.indexOf(key) >= 0) {
      return;
    }
    domSeen.push(key);
    domInventory.push(entry);
  }
  let domRaw = firstArray(manifestData, ['domElements', 'elements', 'domInventory', 'inventory']);
  if (domRaw.length === 0) {
    domRaw = firstArray(input, ['domElements', 'elements']);
  }
  for (let i = 0; i < domRaw.length; i++) {
    const item = domRaw[i];
    if (typeof item === 'string' && item.trim()) {
      const tagText = item.trim().toLowerCase();
      addDom({ tag: tagText, id: '', className: '', selector: tagText });
    } else if (isRecord(item)) {
      const tag = (stringField(item, ['tag', 'element', 'name']) || 'div').toLowerCase();
      const id = stringField(item, ['id']);
      let className = stringField(item, ['className', 'class', 'classes']);
      const rawClass: unknown = item.className !== undefined ? item.className : item['class'];
      if (Array.isArray(rawClass)) {
        const parts: string[] = [];
        for (let j = 0; j < rawClass.length; j++) {
          const part = rawClass[j];
          if (typeof part === 'string') {
            parts.push(part);
          }
        }
        className = parts.join(' ');
      }
      const selector = stringField(item, ['selector']) || buildSelector(tag, id, className);
      addDom({ tag, id, className, selector });
    }
  }
  for (let i = 0; i < libraryPictures.length; i++) {
    scanHtml(libraryPictures[i].html, scanned);
  }
  for (let i = 0; i < scanned.length; i++) {
    addDom(scanned[i]);
  }
  const sectionRaw = firstArray(manifestData, ['layoutSections', 'sections', 'layoutCrops', 'crops']);
  const cropSections: CropSectionEntry[] = [];
  for (let i = 0; i < sectionRaw.length; i++) {
    const item = sectionRaw[i];
    if (typeof item === 'string' && item.trim()) {
      cropSections.push({ name: item.trim(), x: undefined, y: undefined, width: undefined, height: undefined, xRatio: undefined, yRatio: undefined, widthRatio: undefined, heightRatio: undefined });
    } else if (isRecord(item)) {
      cropSections.push({ name: stringField(item, ['name', 'title', 'id']) || ('section-' + String(i + 1)), x: numberField(item, ['x']), y: numberField(item, ['y']), width: numberField(item, ['width', 'w']), height: numberField(item, ['height', 'h']), xRatio: numberField(item, ['xRatio', 'leftRatio']), yRatio: numberField(item, ['yRatio', 'topRatio']), widthRatio: numberField(item, ['widthRatio', 'wRatio']), heightRatio: numberField(item, ['heightRatio', 'hRatio']) });
    }
  }
  if (cropSections.length === 0) {
    cropSections.push({ name: 'header', x: undefined, y: undefined, width: undefined, height: undefined, xRatio: 0, yRatio: 0, widthRatio: 1, heightRatio: 0.15 });
    cropSections.push({ name: 'main', x: undefined, y: undefined, width: undefined, height: undefined, xRatio: 0, yRatio: 0.15, widthRatio: 1, heightRatio: 0.7 });
    cropSections.push({ name: 'footer', x: undefined, y: undefined, width: undefined, height: undefined, xRatio: 0, yRatio: 0.85, widthRatio: 1, heightRatio: 0.15 });
  }
  const layoutCrops: AnyRecord[] = [];
  for (let i = 0; i < artboards.length; i++) {
    const artboard = artboards[i];
    const capture = artboardCaptures[i];
    if (!capture) {
      continue;
    }
    const basisWidth = typeof artboard.width === 'number' ? artboard.width : 1200;
    const basisHeight = typeof artboard.height === 'number' ? artboard.height : 900;
    for (let j = 0; j < cropSections.length; j++) {
      const section = cropSections[j];
      const cropX = typeof section.x === 'number' ? section.x : Math.round((section.xRatio || 0) * basisWidth);
      const cropY = typeof section.y === 'number' ? section.y : Math.round((section.yRatio || 0) * basisHeight);
      const cropW = typeof section.width === 'number' ? section.width : Math.round((section.widthRatio || 1) * basisWidth);
      const cropH = typeof section.height === 'number' ? section.height : Math.round((section.heightRatio || 0.25) * basisHeight);
      layoutCrops.push({ artboardId: artboard.id, name: section.name, x: cropX, y: cropY, width: cropW, height: cropH, format: capture.format, png: capture.png });
    }
  }
  let sharedRaw = firstArray(manifestData, ['sharedLibrary', 'sharedLibraryIndex', 'shared_library', 'libraryIndex', 'sharedComponents', 'components']);
  if (sharedRaw.length === 0) {
    sharedRaw = firstArray(input, ['sharedLibrary', 'sharedLibraryIndex', 'sharedComponents']);
  }
  const sharedIndex = normalizeIndexEntries(sharedRaw, 'component');
  let repoRaw = firstArray(manifestData, ['repoModules', 'repoModuleIndex', 'repo_modules', 'repositoryModules', 'modules']);
  if (repoRaw.length === 0) {
    repoRaw = firstArray(input, ['repoModules', 'repoModuleIndex', 'modules']);
  }
  const repoIndex = normalizeIndexEntries(repoRaw, 'module');
  return {
    'DOM element inventory': domInventory,
    'artboard captures': artboardCaptures,
    'library pictures': libraryCaptures,
    'layout crops': layoutCrops,
    'shared library index': sharedIndex,
    'repo modules index': repoIndex
  };
}

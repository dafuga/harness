export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => { const error = new Error(message) as Error & { code: string }; error.code = code; throw error; };
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail('INVALID_REQUEST', 'input must be an object');
  const requestText = input.requestText;
  const previousDesign = input.previousDesign;
  if (typeof requestText !== 'string' || requestText.trim().length === 0) fail('INVALID_REQUEST', 'requestText is required');
  if (previousDesign === undefined || previousDesign === null || (typeof previousDesign === 'string' && previousDesign.trim().length === 0)) fail('INVALID_REQUEST', 'previousDesign is required');
  const text = requestText.trim();
  if (text.toLowerCase() === 'no change') fail('NO_CHANGE', 'requestText contains no change');
  let designObject: unknown = null;
  let designText = '';
  if (typeof previousDesign === 'string') {
    designText = previousDesign.trim();
    if (designText.startsWith('{') || designText.startsWith('[')) {
      try { designObject = JSON.parse(designText); } catch { return fail('INVALID_SCHEMA', 'previousDesign is not valid JSON'); }
    }
  } else if (typeof previousDesign === 'object' && !Array.isArray(previousDesign)) {
    designObject = previousDesign;
    try { designText = JSON.stringify(previousDesign); } catch { return fail('INVALID_SCHEMA', 'previousDesign is not serializable'); }
  } else {
    fail('INVALID_SCHEMA', 'previousDesign must be an object or string');
  }
  if (text === designText) fail('NO_CHANGE', 'requestText matches previousDesign');
  if (designObject && typeof designObject === 'object') {
    const root = designObject as Record<string, unknown>;
    const pageIds = new Set<string>();
    const pagePaths = new Set<string>();
    if ('pages' in root) {
      if (!Array.isArray(root.pages)) fail('INVALID_SCHEMA', 'pages must be an array');
      if (root.pages.length === 0) fail('LOST_PAGES', 'previousDesign has no pages');
      for (const page of root.pages) {
        if (!page || typeof page !== 'object' || Array.isArray(page)) fail('INVALID_SCHEMA', 'each page must be an object');
        const p = page as Record<string, unknown>;
        const pid = typeof p.id === 'string' ? p.id : typeof p.pageId === 'string' ? p.pageId : typeof p.id === 'number' ? String(p.id) : '';
        const ppath = typeof p.path === 'string' ? p.path : typeof p.route === 'string' ? p.route : '';
        if (!pid && !ppath) fail('INVALID_SCHEMA', 'each page needs an id or path');
        if (pid) pageIds.add(pid);
        if (ppath) { pagePaths.add(ppath); pagePaths.add(ppath.replace(/^\//, '')); }
      }
    }
    const navKeys = new Set(['href', 'target', 'navigateTo', 'toPage', 'targetPage', 'targetPageId', 'destination', 'destinationPage', 'route', 'to', 'pageId']);
    const seenIds = new Set<string>();
    const visited = new Set<object>();
    const stack: unknown[] = [root];
    while (stack.length > 0) {
      const node = stack.pop();
      if (Array.isArray(node)) { for (const item of node) stack.push(item); continue; }
      if (!node || typeof node !== 'object') continue;
      if (visited.has(node)) continue;
      visited.add(node);
      const obj = node as Record<string, unknown>;
      if (typeof obj.id === 'string' || typeof obj.id === 'number') {
        const idKey = String(obj.id);
        if (seenIds.has(idKey)) fail('DUPLICATE_IDS', 'duplicate id: ' + idKey);
        seenIds.add(idKey);
      }
      const nodeType = String(obj.type ?? obj.kind ?? '').toLowerCase();
      if (nodeType === 'button' || nodeType === 'action' || nodeType === 'link') {
        const hasAction = ['action', 'mockAction', 'onClick', 'href', 'target', 'navigateTo', 'navigation', 'to', 'toPage'].some((k) => typeof obj[k] === 'string' && String(obj[k]).trim().length > 0);
        if (!hasAction) fail('MISSING_MOCK_ACTION', 'interactive element is missing a mock action');
      }
      if (obj.mockAction !== undefined && obj.mockAction !== null && typeof obj.mockAction !== 'string') fail('INVALID_SCHEMA', 'mockAction must be a string');
      for (const [key, value] of Object.entries(obj)) {
        if (typeof value === 'string' && navKeys.has(key) && pageIds.size > 0) {
          const raw = value.trim();
          if (raw && !raw.startsWith('http://') && !raw.startsWith('https://') && !raw.startsWith('mailto:')) {
            const norm = raw.replace(/^#\/?/, '').replace(/^\//, '');
            if (!pageIds.has(raw) && !pageIds.has(norm) && !pagePaths.has(raw) && !pagePaths.has(norm)) fail('BROKEN_NAVIGATION', 'navigation target not found: ' + raw);
          }
        }
        if (value && typeof value === 'object') stack.push(value);
      }
    }
  }
  return { validatedRequest: { requestText: text, previousDesign: designObject !== null ? designObject : designText } };
}

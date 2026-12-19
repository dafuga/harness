export async function executeDrawPages(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declared: string[] = ['INVALID_REQUEST', 'INVALID_SCHEMA', 'BROKEN_NAVIGATION', 'MISSING_MOCK_ACTION', 'DUPLICATE_IDS', 'LOST_PAGES', 'NO_CHANGE'];
  function fail(code: string, message: string): never {
    const err = new Error(message) as Error & { code: string };
    err.code = declared.indexOf(code) >= 0 ? code : 'INVALID_SCHEMA';
    throw err;
  }
  function isObj(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
  if (!isObj(input)) fail('INVALID_REQUEST', 'Input must be an object.');
  const validatedRequest = (input as Record<string, unknown>).validatedRequest;
  if (!isObj(validatedRequest)) fail('INVALID_REQUEST', 'validatedRequest is required and must be an object.');
  const requestText = validatedRequest.requestText;
  if (typeof requestText !== 'string' || requestText.trim().length === 0) fail('INVALID_REQUEST', 'validatedRequest.requestText must be a non-empty string.');
  const previousDesignRaw = validatedRequest.previousDesign;
  let previousPages: Record<string, unknown>[] = [];
  let previousDesign: Record<string, unknown> | null = null;
  if (previousDesignRaw !== undefined) {
    if (!isObj(previousDesignRaw)) fail('INVALID_REQUEST', 'validatedRequest.previousDesign must be an object when present.');
    previousDesign = previousDesignRaw;
    if (previousDesignRaw.pages !== undefined) {
      if (!Array.isArray(previousDesignRaw.pages)) fail('INVALID_REQUEST', 'previousDesign.pages must be an array.');
      previousPages = previousDesignRaw.pages.filter(isObj) as Record<string, unknown>[];
    }
  }
  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({
      prompt: 'Draw pages as structured data only, with stable page IDs, titles, sections, mock records and local actions with targets, preserving unchanged pages; no code, scripts, markup or external URLs. Return draftDesign with pages, navigation and elements.',
      facts: { validatedRequest: validatedRequest },
    });
  } catch (caught) {
    if (caught instanceof Error) {
      const errObj = caught as Error & { code?: unknown };
      if (typeof errObj.code !== 'string' || errObj.code.length === 0) errObj.code = 'INVALID_SCHEMA';
      throw caught;
    }
    fail('INVALID_SCHEMA', 'Model call failed.');
  }
  if (!isObj(reply)) fail('INVALID_SCHEMA', 'Model reply must be a non-object-free object.');
  const replyCode = (reply as Record<string, unknown>).code;
  const replyError = (reply as Record<string, unknown>).error;
  const refusedFlag = (reply as Record<string, unknown>).refused;
  if (refusedFlag === true || (typeof replyError === 'string' && replyError.length > 0) || isObj(replyError)) {
    if (typeof replyCode === 'string' && declared.indexOf(replyCode) >= 0) fail(replyCode, 'Model reply refused the request.');
    fail('INVALID_REQUEST', 'Model reply refused the request.');
  }
  const draftDesign = (reply as Record<string, unknown>).draftDesign;
  if (!isObj(draftDesign)) fail('INVALID_SCHEMA', 'Model reply must contain draftDesign as an object.');
  const pagesRaw = draftDesign.pages;
  if (!Array.isArray(pagesRaw) || pagesRaw.length === 0) fail('INVALID_SCHEMA', 'draftDesign.pages must be a non-empty array.');
  const pageIds: string[] = [];
  for (const page of pagesRaw) {
    if (!isObj(page)) fail('INVALID_SCHEMA', 'Each draft page must be an object.');
    const pageId = page.id;
    const pageTitle = page.title;
    if (typeof pageId !== 'string' || pageId.length === 0) fail('INVALID_SCHEMA', 'Each draft page must have a non-empty string id.');
    if (typeof pageTitle !== 'string' || pageTitle.length === 0) fail('INVALID_SCHEMA', 'Each draft page must have a non-empty string title.');
    if (pageIds.indexOf(pageId) >= 0) fail('DUPLICATE_IDS', 'Duplicate page id: ' + pageId);
    pageIds.push(pageId);
    if (page.sections !== undefined && !Array.isArray(page.sections)) fail('INVALID_SCHEMA', 'Page sections must be an array when present.');
    if (Array.isArray(page.sections)) {
      for (const section of page.sections) {
        if (!isObj(section)) fail('INVALID_SCHEMA', 'Each section must be an object.');
      }
    }
  }
  for (const prev of previousPages) {
    const prevId = prev.id;
    if (typeof prevId === 'string' && prevId.length > 0 && pageIds.indexOf(prevId) < 0) fail('LOST_PAGES', 'Draft is missing previous page: ' + prevId);
  }
  function checkElements(elements: unknown, where: string): void {
    if (elements === undefined) return;
    if (!Array.isArray(elements)) fail('INVALID_SCHEMA', where + ' must be an array.');
    const seen: string[] = [];
    for (const el of elements as unknown[]) {
      if (!isObj(el)) fail('INVALID_SCHEMA', 'Each element must be an object.');
      if (!isObj(pageIds as unknown) && false) {}
      const elId = el.id;
      if (typeof elId === 'string' && elId.length > 0) {
        if (seen.indexOf(elId) >= 0) fail('DUPLICATE_IDS', 'Duplicate element id: ' + elId);
        seen.push(elId);
      }
      const elType = el.type;
      const mockAction = el.mockAction;
      const action = el.action;
      let target: string | null = null;
      if (typeof mockAction === 'string' && mockAction.length > 0) {
        const prefix = 'navigate:';
        if (mockAction.indexOf(prefix) === 0) target = mockAction.slice(prefix.length);
      }
      if (isObj(action)) {
        const actionTarget = action.target;
        if (typeof actionTarget === 'string' && actionTarget.length > 0) target = actionTarget;
        const actionTo = action.to;
        if (typeof actionTo === 'string' && actionTo.length > 0 && target === null) target = actionTo;
      }
      const isButton = elType === 'button';
      const hasMock = typeof mockAction === 'string' && mockAction.length > 0;
      const hasAction = isObj(action);
      if (isButton && !hasMock && !hasAction) fail('MISSING_MOCK_ACTION', 'Button element is missing a mock action.');
      if (hasAction && !hasMock && target === null) fail('MISSING_MOCK_ACTION', 'Local action is missing a target.');
      if (target !== null && pageIds.indexOf(target) < 0) fail('BROKEN_NAVIGATION', 'Action target is not a known page: ' + target);
    }
  }
  checkElements(draftDesign.elements, 'draftDesign.elements');
  for (const page of pagesRaw) {
    if (isObj(page)) checkElements(page.elements, 'page elements');
  }
  const navigationRaw = draftDesign.navigation;
  if (navigationRaw !== undefined) {
    if (!Array.isArray(navigationRaw)) fail('INVALID_SCHEMA', 'draftDesign.navigation must be an array.');
    for (const link of navigationRaw) {
      if (!isObj(link)) fail('INVALID_SCHEMA', 'Each navigation entry must be an object.');
      const from = link.from;
      const to = link.to;
      if (typeof from !== 'string' || pageIds.indexOf(from) < 0) fail('BROKEN_NAVIGATION', 'Navigation source is not a known page.');
      if (typeof to !== 'string' || pageIds.indexOf(to) < 0) fail('BROKEN_NAVIGATION', 'Navigation target is not a known page.');
    }
  }
  if (previousDesign !== null) {
    try {
      if (JSON.stringify(draftDesign) === JSON.stringify(previousDesign)) fail('NO_CHANGE', 'Draft design is unchanged from the previous design.');
    } catch (caught) {
      const codeVal = (caught as Error & { code?: unknown }).code;
      if (codeVal === 'NO_CHANGE') throw caught;
      fail('INVALID_SCHEMA', 'Draft design could not be compared.');
    }
  }
  return { draftDesign: draftDesign };
}

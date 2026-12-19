function fail(code: string, message: string): never {
  const e = new Error(message) as Error & { code: string };
  e.code = code;
  throw e;
}
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
function hasExactKeys(obj: Record<string, unknown>, keys: string[]): boolean {
  const actual = Object.keys(obj);
  return actual.length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(obj, k));
}
function isString(v: unknown): v is string { return typeof v === "string"; }
function stable(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(stable).join(",") + "]";
  if (isRecord(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + stable(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
function validateDesign(d: unknown): Record<string, unknown> {
  if (!isRecord(d)) fail("INVALID_SCHEMA", "Design must be an object");
  if (!hasExactKeys(d, ["title", "pages"])) fail("INVALID_SCHEMA", "Design must have exactly title and pages");
  if (!isString(d.title)) fail("INVALID_SCHEMA", "Design.title must be a string");
  if (!Array.isArray(d.pages)) fail("INVALID_SCHEMA", "Design.pages must be an array");
  if (d.pages.length === 0) fail("BROKEN_NAVIGATION", "Design must contain at least one page");
  const ids: string[] = [];
  for (const page of d.pages) {
    if (!isRecord(page)) fail("INVALID_SCHEMA", "Page must be an object");
    if (!hasExactKeys(page, ["id", "title", "subtitle", "layout", "sections"])) fail("INVALID_SCHEMA", "Page must have exactly id, title, subtitle, layout, sections");
    if (!isString(page.id) || page.id.trim() === "") fail("BROKEN_NAVIGATION", "Page id must be a nonempty string");
    ids.push(page.id);
    if (!isString(page.title) || !isString(page.subtitle)) fail("INVALID_SCHEMA", "Page title and subtitle must be strings");
    if (page.layout !== "board" && page.layout !== "gallery" && page.layout !== "list") fail("INVALID_SCHEMA", "Page layout must be board, gallery or list");
    if (!Array.isArray(page.sections)) fail("INVALID_SCHEMA", "Page.sections must be an array");
    if (page.sections.length === 0) fail("BROKEN_NAVIGATION", "Page must contain at least one section");
    for (const section of page.sections) {
      if (!isRecord(section)) fail("INVALID_SCHEMA", "Section must be an object");
      if (!hasExactKeys(section, ["title", "records"])) fail("INVALID_SCHEMA", "Section must have exactly title and records");
      if (!isString(section.title)) fail("INVALID_SCHEMA", "Section.title must be a string");
      if (!Array.isArray(section.records)) fail("INVALID_SCHEMA", "Section.records must be an array");
      for (const record of section.records) {
        if (!isRecord(record)) fail("INVALID_SCHEMA", "Record must be an object");
        if (!isString(record.action) || record.action.trim() === "") fail("MISSING_MOCK_ACTION", "Record.action must be a nonempty local label");
        if (!hasExactKeys(record, ["title", "project", "meta", "detail", "action"])) fail("INVALID_SCHEMA", "Record must have exactly title, project, meta, detail, action");
        if (!isString(record.title) || !isString(record.project) || !isString(record.meta) || !isString(record.detail)) fail("INVALID_SCHEMA", "Record title, project, meta and detail must be strings");
      }
    }
  }
  if (new Set(ids).size !== ids.length) fail("DUPLICATE_IDS", "Page ids must be unique");
  return d;
}
export async function executeValidateRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail("INVALID_REQUEST", "Input must be an object");
  if (!Object.prototype.hasOwnProperty.call(input, "requestText") || !Object.prototype.hasOwnProperty.call(input, "previousDesign")) fail("INVALID_REQUEST", "requestText and previousDesign are required");
  const requestText = input.requestText;
  const previousDesign = input.previousDesign;
  if (!isString(requestText) || requestText.trim() === "") fail("INVALID_REQUEST", "requestText must be a nonempty string");
  let previous: Record<string, unknown> | null = null;
  if (previousDesign !== null) previous = validateDesign(previousDesign);
  if (Object.prototype.hasOwnProperty.call(input, "draftDesign") && input.draftDesign !== undefined) {
    const draft = validateDesign(input.draftDesign);
    const draftPages = draft.pages as Record<string, unknown>[];
    const draftIds = new Set(draftPages.map((p) => p.id as string));
    const previousPages = previous ? (previous.pages as Record<string, unknown>[]) : [];
    if (previousPages.some((p) => !draftIds.has(p.id as string))) fail("LOST_PAGES", "A previous page is missing from the draft");
    if (previous !== null && stable(draft) === stable(previous)) fail("NO_CHANGE", "Draft design is unchanged from previous design");
  }
  return { validatedRequest: { requestText, previousDesign } };
}

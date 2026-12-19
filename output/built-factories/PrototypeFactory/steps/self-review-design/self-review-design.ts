function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(value, key);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonical(item)).join(",") + "]";
  }
  if (isRecord(value)) {
    const keys = Object.keys(value).sort();
    const parts: string[] = [];
    for (const key of keys) {
      parts.push(JSON.stringify(key) + ":" + canonical(value[key]));
    }
    return "{" + parts.join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

const LAYOUTS: string[] = ["board", "gallery", "list", "stack", "split", "tabs", "grid"];
const NAV_KEYS: string[] = [
  "navigation",
  "nav",
  "links",
  "link",
  "target",
  "targetpage",
  "targetpageid",
  "pageid",
  "goto",
  "route",
  "href",
  "navtarget",
  "page",
  "to"
];

function collectTargetStrings(value: unknown, out: string[]): void {
  if (typeof value === "string") {
    out.push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectTargetStrings(item, out);
    return;
  }
  if (isRecord(value)) {
    const targetKeys = ["target", "targetPageId", "targetPage", "pageId", "page_id", "to", "id"];
    let found = false;
    for (const key of targetKeys) {
      if (typeof value[key] === "string") {
        out.push(value[key] as string);
        found = true;
      }
    }
    if (!found) {
      for (const key of Object.keys(value)) collectTargetStrings(value[key], out);
    }
  }
}

function scanNavigation(value: unknown, pageIds: Set<string>): void {
  if (Array.isArray(value)) {
    for (const item of value) scanNavigation(item, pageIds);
    return;
  }
  if (!isRecord(value)) return;
  for (const key of Object.keys(value)) {
    if (NAV_KEYS.indexOf(key.toLowerCase()) >= 0) {
      const targets: string[] = [];
      collectTargetStrings(value[key], targets);
      for (const raw of targets) {
        const trimmed = raw.trim();
        if (trimmed.length === 0) fail("BROKEN_NAVIGATION");
        let candidate = trimmed;
        if (candidate.indexOf("#") === 0) candidate = candidate.slice(1);
        if (candidate.indexOf("/") >= 0) {
          const parts = candidate.split("/").filter((part) => part.length > 0);
          candidate = parts.length > 0 ? parts[parts.length - 1] : candidate;
        }
        if (!pageIds.has(candidate) && !pageIds.has(trimmed)) {
          fail("BROKEN_NAVIGATION");
        }
      }
    } else {
      scanNavigation(value[key], pageIds);
    }
  }
}

function scanMissingActions(draft: Record<string, unknown>): void {
  const pages = draft["pages"];
  if (!Array.isArray(pages)) return;
  for (const page of pages) {
    if (!isRecord(page)) continue;
    const sections = page["sections"];
    if (!Array.isArray(sections)) continue;
    for (const section of sections) {
      if (!isRecord(section)) continue;
      const records = section["records"];
      if (!Array.isArray(records)) continue;
      for (const record of records) {
        if (!isRecord(record)) continue;
        if (!hasOwn(record, "action") || !isNonEmptyString(record["action"])) {
          fail("MISSING_MOCK_ACTION");
        }
      }
    }
  }
}

function rejectExtraKeys(value: Record<string, unknown>, allowed: string[]): void {
  for (const key of Object.keys(value)) {
    if (allowed.indexOf(key) < 0) fail("INVALID_SCHEMA");
  }
}

function requireKeys(value: Record<string, unknown>, required: string[]): void {
  for (const key of required) {
    if (!hasOwn(value, key)) fail("INVALID_SCHEMA");
  }
}

function validateSchema(draft: Record<string, unknown>): void {
  rejectExtraKeys(draft, ["title", "pages"]);
  requireKeys(draft, ["title", "pages"]);
  if (!isNonEmptyString(draft["title"])) fail("INVALID_SCHEMA");
  const pages = draft["pages"];
  if (!Array.isArray(pages) || pages.length === 0) fail("INVALID_SCHEMA");
  for (const pageValue of pages) {
    if (!isRecord(pageValue)) fail("INVALID_SCHEMA");
    rejectExtraKeys(pageValue, ["id", "title", "subtitle", "layout", "sections"]);
    requireKeys(pageValue, ["id", "title", "subtitle", "layout", "sections"]);
    if (!isNonEmptyString(pageValue["id"])) fail("INVALID_SCHEMA");
    if (!isNonEmptyString(pageValue["title"])) fail("INVALID_SCHEMA");
    if (!isNonEmptyString(pageValue["subtitle"])) fail("INVALID_SCHEMA");
    if (typeof pageValue["layout"] !== "string" || LAYOUTS.indexOf(pageValue["layout"]) < 0) {
      fail("INVALID_SCHEMA");
    }
    const sections = pageValue["sections"];
    if (!Array.isArray(sections)) fail("INVALID_SCHEMA");
    for (const sectionValue of sections) {
      if (!isRecord(sectionValue)) fail("INVALID_SCHEMA");
      rejectExtraKeys(sectionValue, ["title", "view", "records"]);
      requireKeys(sectionValue, ["title", "records"]);
      if (!isNonEmptyString(sectionValue["title"])) fail("INVALID_SCHEMA");
      if (hasOwn(sectionValue, "view") && !isNonEmptyString(sectionValue["view"])) {
        fail("INVALID_SCHEMA");
      }
      const records = sectionValue["records"];
      if (!Array.isArray(records)) fail("INVALID_SCHEMA");
      for (const recordValue of records) {
        if (!isRecord(recordValue)) fail("INVALID_SCHEMA");
        rejectExtraKeys(recordValue, ["title", "project", "meta", "detail", "action", "preview"]);
        requireKeys(recordValue, ["title", "project", "meta", "detail", "action"]);
        if (!isNonEmptyString(recordValue["title"])) fail("INVALID_SCHEMA");
        if (!isNonEmptyString(recordValue["project"])) fail("INVALID_SCHEMA");
        if (!isNonEmptyString(recordValue["meta"])) fail("INVALID_SCHEMA");
        if (!isNonEmptyString(recordValue["detail"])) fail("INVALID_SCHEMA");
        if (!isNonEmptyString(recordValue["action"])) fail("INVALID_SCHEMA");
        if (hasOwn(recordValue, "preview")) {
          const preview = recordValue["preview"];
          if (!isRecord(preview)) fail("INVALID_SCHEMA");
          rejectExtraKeys(preview, ["view", "items"]);
          requireKeys(preview, ["view", "items"]);
          if (!isNonEmptyString(preview["view"])) fail("INVALID_SCHEMA");
          const items = preview["items"];
          if (!Array.isArray(items)) fail("INVALID_SCHEMA");
          for (const item of items) {
            if (typeof item !== "string") fail("INVALID_SCHEMA");
          }
        }
      }
    }
  }
}

function validatePrevious(previous: unknown): void {
  if (previous === null) return;
  if (!isRecord(previous)) fail("INVALID_REQUEST");
  if (!isNonEmptyString(previous["title"])) fail("INVALID_REQUEST");
  const pages = previous["pages"];
  if (!Array.isArray(pages)) fail("INVALID_REQUEST");
  for (const page of pages) {
    if (!isRecord(page) || !isNonEmptyString(page["id"])) fail("INVALID_REQUEST");
  }
}

export async function executeSelfReviewDesign(input: Record<string, unknown>, deps: { ai: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  void deps;
  if (!isRecord(input)) fail("INVALID_REQUEST");
  if (!hasOwn(input, "draftDesign") || !hasOwn(input, "previousDesign")) fail("INVALID_REQUEST");
  const draftDesign = input["draftDesign"];
  const previousDesign = input["previousDesign"];
  if (!isRecord(draftDesign)) fail("INVALID_REQUEST");
  if (previousDesign !== null && !isRecord(previousDesign)) fail("INVALID_REQUEST");
  validatePrevious(previousDesign);
  const pagesValue = draftDesign["pages"];
  if (Array.isArray(pagesValue) && pagesValue.length === 0) fail("BROKEN_NAVIGATION");
  const pageIds = new Set<string>();
  if (Array.isArray(pagesValue)) {
    for (const page of pagesValue) {
      if (isRecord(page) && typeof page["id"] === "string") {
        const id = page["id"] as string;
        if (id.trim().length === 0) fail("BROKEN_NAVIGATION");
        if (pageIds.has(id)) fail("DUPLICATE_IDS");
        pageIds.add(id);
      }
    }
  }
  scanNavigation(draftDesign, pageIds);
  scanMissingActions(draftDesign);
  validateSchema(draftDesign);
  const previousPages: Record<string, unknown>[] = [];
  if (isRecord(previousDesign) && Array.isArray(previousDesign["pages"])) {
    for (const page of previousDesign["pages"] as unknown[]) {
      if (isRecord(page)) previousPages.push(page);
    }
  }
  const previousById = new Map<string, Record<string, unknown>>();
  for (const page of previousPages) {
    if (typeof page["id"] === "string") previousById.set(page["id"], page);
  }
  const draftPages = draftDesign["pages"] as Record<string, unknown>[];
  for (const previousPage of previousPages) {
    const id = previousPage["id"];
    if (typeof id === "string" && !pageIds.has(id)) fail("LOST_PAGES");
  }
  const changedPageIds: string[] = [];
  for (const page of draftPages) {
    const id = page["id"] as string;
    const previousPage = previousById.get(id);
    if (!previousPage || canonical(previousPage) !== canonical(page)) {
      changedPageIds.push(id);
    }
  }
  if (previousDesign !== null && changedPageIds.length === 0) fail("NO_CHANGE");
  return { approvedDesign: draftDesign, changedPageIds: changedPageIds };
}

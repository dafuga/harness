export async function executeDrawPages(
  input: Record<string, unknown>,
  deps: {
    tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>;
    model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>>;
  }
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("INVALID_REQUEST");
  }
  if (!("validatedRequest" in input)) {
    fail("INVALID_REQUEST");
  }
  const validatedRequest: unknown = input.validatedRequest;
  if (!isRecord(validatedRequest)) {
    fail("INVALID_REQUEST");
  }
  if (!("requestText" in validatedRequest)) {
    fail("INVALID_REQUEST");
  }
  if (!("previousDesign" in validatedRequest)) {
    fail("INVALID_REQUEST");
  }
  if (!isNonemptyString(validatedRequest.requestText)) {
    fail("INVALID_REQUEST");
  }
  const previousDesign: unknown = validatedRequest.previousDesign;
  if (previousDesign !== null) {
    if (validateDesign(previousDesign) !== null) {
      fail("INVALID_REQUEST");
    }
  }
  if (typeof deps.model !== "function") {
    fail("INVALID_SCHEMA");
  }
  const prompt: string =
    "Draw pages as structured data for this validated request. " +
    "Return draftDesign with stable page IDs, titles, subtitles, layouts, sections, mock records and a nonempty local action label on every record. " +
    "Preserve every previous page when previousDesign is present. " +
    "Request: " +
    validatedRequest.requestText +
    " PreviousDesign: " +
    JSON.stringify(previousDesign);
  const reply: Record<string, unknown> = await deps.model({
    prompt: prompt,
    facts: { validatedRequest: validatedRequest },
  });
  if (!isRecord(reply)) {
    fail("INVALID_SCHEMA");
  }
  if (!("draftDesign" in reply)) {
    fail("INVALID_SCHEMA");
  }
  const draftDesign: unknown = reply.draftDesign;
  const designError: string | null = validateDesign(draftDesign);
  if (designError !== null) {
    fail(designError);
  }
  if (isRecord(draftDesign) && Array.isArray(draftDesign.pages)) {
    const newIds: string[] = [];
    for (const pageValue of draftDesign.pages) {
      if (isRecord(pageValue) && typeof pageValue.id === "string") {
        newIds.push(pageValue.id);
      }
    }
    const previousPages: unknown[] =
      isRecord(previousDesign) && Array.isArray(previousDesign.pages)
        ? previousDesign.pages
        : [];
    for (const previousPageValue of previousPages) {
      if (isRecord(previousPageValue) && typeof previousPageValue.id === "string") {
        if (!newIds.includes(previousPageValue.id)) {
          fail("LOST_PAGES");
        }
      }
    }
    if (previousDesign !== null && deepEqual(draftDesign, previousDesign)) {
      fail("NO_CHANGE");
    }
  }
  return { draftDesign: draftDesign };
}

function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonemptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function hasOnlyKeys(
  record: Record<string, unknown>,
  allowed: string[]
): boolean {
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      return false;
    }
  }
  return true;
}

function deepEqual(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return false;
    }
    for (let index = 0; index < left.length; index += 1) {
      if (!deepEqual(left[index], right[index])) {
        return false;
      }
    }
    return true;
  }
  if (isRecord(left) && isRecord(right)) {
    const leftKeys: string[] = Object.keys(left);
    const rightKeys: string[] = Object.keys(right);
    if (leftKeys.length !== rightKeys.length) {
      return false;
    }
    for (const key of leftKeys) {
      if (!(key in right)) {
        return false;
      }
      if (!deepEqual(left[key], right[key])) {
        return false;
      }
    }
    return true;
  }
  return false;
}

function validateDesign(value: unknown): string | null {
  if (!isRecord(value)) {
    return "INVALID_SCHEMA";
  }
  if (!hasOnlyKeys(value, ["title", "pages"])) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.title)) {
    return "INVALID_SCHEMA";
  }
  if (!Array.isArray(value.pages)) {
    return "INVALID_SCHEMA";
  }
  if (value.pages.length === 0) {
    return "BROKEN_NAVIGATION";
  }
  const seenIds: string[] = [];
  for (const pageValue of value.pages) {
    const pageError: string | null = validatePage(pageValue, seenIds);
    if (pageError !== null) {
      return pageError;
    }
  }
  return null;
}

function validatePage(value: unknown, seenIds: string[]): string | null {
  if (!isRecord(value)) {
    return "INVALID_SCHEMA";
  }
  if (
    !hasOnlyKeys(value, [
      "id",
      "title",
      "subtitle",
      "layout",
      "sections",
    ])
  ) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.id)) {
    return "INVALID_SCHEMA";
  }
  if (seenIds.includes(value.id)) {
    return "DUPLICATE_IDS";
  }
  seenIds.push(value.id);
  if (!isNonemptyString(value.title)) {
    return "INVALID_SCHEMA";
  }
  if (!isString(value.subtitle)) {
    return "INVALID_SCHEMA";
  }
  if (
    value.layout !== "board" &&
    value.layout !== "gallery" &&
    value.layout !== "list" &&
    value.layout !== "stack" &&
    value.layout !== "split" &&
    value.layout !== "tabs" &&
    value.layout !== "grid"
  ) {
    return "INVALID_SCHEMA";
  }
  if (!Array.isArray(value.sections)) {
    return "INVALID_SCHEMA";
  }
  if (value.sections.length === 0) {
    return "INVALID_SCHEMA";
  }
  for (const sectionValue of value.sections) {
    const sectionError: string | null = validateSection(sectionValue);
    if (sectionError !== null) {
      return sectionError;
    }
  }
  return null;
}

function validateSection(value: unknown): string | null {
  if (!isRecord(value)) {
    return "INVALID_SCHEMA";
  }
  if (!hasOnlyKeys(value, ["title", "view", "records"])) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.title)) {
    return "INVALID_SCHEMA";
  }
  if ("view" in value && !isNonemptyString(value.view)) {
    return "INVALID_SCHEMA";
  }
  if (!Array.isArray(value.records)) {
    return "INVALID_SCHEMA";
  }
  for (const recordValue of value.records) {
    const recordError: string | null = validateRecord(recordValue);
    if (recordError !== null) {
      return recordError;
    }
  }
  return null;
}

function validateRecord(value: unknown): string | null {
  if (!isRecord(value)) {
    return "INVALID_SCHEMA";
  }
  if (
    !hasOnlyKeys(value, [
      "title",
      "project",
      "meta",
      "detail",
      "action",
      "preview",
    ])
  ) {
    return "INVALID_SCHEMA";
  }
  if (!("action" in value) || !isNonemptyString(value.action)) {
    return "MISSING_MOCK_ACTION";
  }
  if (!isNonemptyString(value.title)) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.project)) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.meta)) {
    return "INVALID_SCHEMA";
  }
  if (!isNonemptyString(value.detail)) {
    return "INVALID_SCHEMA";
  }
  if ("preview" in value) {
    const preview: unknown = value.preview;
    if (!isRecord(preview)) {
      return "INVALID_SCHEMA";
    }
    if (!hasOnlyKeys(preview, ["view", "items"])) {
      return "INVALID_SCHEMA";
    }
    if (!isNonemptyString(preview.view)) {
      return "INVALID_SCHEMA";
    }
    if (!Array.isArray(preview.items)) {
      return "INVALID_SCHEMA";
    }
    for (const item of preview.items) {
      if (!isNonemptyString(item)) {
        return "INVALID_SCHEMA";
      }
    }
  }
  return null;
}

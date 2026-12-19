type Layout = "board" | "gallery" | "list" | "stack" | "split" | "tabs" | "grid";

function fail(code: string): never {
  const error = new Error(code) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isLayout(value: unknown): value is Layout {
  return (
    value === "board" ||
    value === "gallery" ||
    value === "list" ||
    value === "stack" ||
    value === "split" ||
    value === "tabs" ||
    value === "grid"
  );
}

function checkKeys(
  record: Record<string, unknown>,
  required: string[],
  allowed: string[]
): void {
  for (const key of required) {
    if (!(key in record)) {
      fail("INVALID_SCHEMA");
    }
  }
  for (const key of Object.keys(record)) {
    if (!allowed.includes(key)) {
      fail("INVALID_SCHEMA");
    }
  }
}

function requireNonEmptyString(value: unknown, code: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    fail(code);
  }
  return value as string;
}

function requireString(value: unknown, code: string): string {
  if (typeof value !== "string") {
    fail(code);
  }
  return value as string;
}

function validatePreview(value: unknown): void {
  if (!isRecord(value)) {
    fail("INVALID_SCHEMA");
  }
  checkKeys(value, ["view", "items"], ["view", "items"]);
  requireNonEmptyString(value.view, "INVALID_SCHEMA");
  if (!Array.isArray(value.items)) {
    fail("INVALID_SCHEMA");
  }
  for (const item of value.items as unknown[]) {
    requireString(item, "INVALID_SCHEMA");
  }
}

function validateRecordItem(value: unknown): void {
  if (!isRecord(value)) {
    fail("INVALID_SCHEMA");
  }
  for (const key of Object.keys(value)) {
    if (
      ![
        "title",
        "project",
        "meta",
        "detail",
        "action",
        "preview",
      ].includes(key)
    ) {
      fail("INVALID_SCHEMA");
    }
  }
  if (
    !("title" in value) ||
    !("project" in value) ||
    !("meta" in value) ||
    !("detail" in value)
  ) {
    fail("INVALID_SCHEMA");
  }
  requireNonEmptyString(value.title, "INVALID_SCHEMA");
  requireNonEmptyString(value.project, "INVALID_SCHEMA");
  requireNonEmptyString(value.meta, "INVALID_SCHEMA");
  requireNonEmptyString(value.detail, "INVALID_SCHEMA");
  if (!("action" in value)) {
    fail("MISSING_MOCK_ACTION");
  }
  requireNonEmptyString(value.action, "MISSING_MOCK_ACTION");
  if ("preview" in value && value.preview !== undefined) {
    validatePreview(value.preview);
  }
}

function validateSection(value: unknown): void {
  if (!isRecord(value)) {
    fail("INVALID_SCHEMA");
  }
  checkKeys(value, ["title", "records"], ["title", "view", "records"]);
  requireNonEmptyString(value.title, "INVALID_SCHEMA");
  if ("view" in value && value.view !== undefined) {
    requireNonEmptyString(value.view, "INVALID_SCHEMA");
  }
  if (!Array.isArray(value.records)) {
    fail("INVALID_SCHEMA");
  }
  for (const record of value.records as unknown[]) {
    validateRecordItem(record);
  }
}

function validatePage(value: unknown, seenIds: Set<string>): void {
  if (!isRecord(value)) {
    fail("INVALID_SCHEMA");
  }
  checkKeys(
    value,
    ["id", "title", "subtitle", "layout", "sections"],
    ["id", "title", "subtitle", "layout", "sections"]
  );
  const id = requireNonEmptyString(value.id, "INVALID_SCHEMA");
  if (seenIds.has(id)) {
    fail("DUPLICATE_IDS");
  }
  seenIds.add(id);
  requireNonEmptyString(value.title, "INVALID_SCHEMA");
  requireString(value.subtitle, "INVALID_SCHEMA");
  if (!isLayout(value.layout)) {
    fail("INVALID_SCHEMA");
  }
  if (!Array.isArray(value.sections)) {
    fail("INVALID_SCHEMA");
  }
  if ((value.sections as unknown[]).length === 0) {
    fail("BROKEN_NAVIGATION");
  }
  for (const section of value.sections as unknown[]) {
    validateSection(section);
  }
}

function validateDesign(value: unknown): void {
  if (!isRecord(value)) {
    fail("INVALID_SCHEMA");
  }
  checkKeys(value, ["title", "pages"], ["title", "pages"]);
  requireNonEmptyString(value.title, "INVALID_SCHEMA");
  if (!Array.isArray(value.pages)) {
    fail("INVALID_SCHEMA");
  }
  if ((value.pages as unknown[]).length === 0) {
    fail("BROKEN_NAVIGATION");
  }
  const seenIds = new Set<string>();
  for (const page of value.pages as unknown[]) {
    validatePage(page, seenIds);
  }
}

export async function executeValidateRequest(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("INVALID_REQUEST");
  }
  if (!("requestText" in input) || !("previousDesign" in input)) {
    fail("INVALID_REQUEST");
  }
  const requestText = input.requestText;
  if (typeof requestText !== "string" || requestText.trim().length === 0) {
    fail("INVALID_REQUEST");
  }
  const previousDesign = input.previousDesign;
  if (previousDesign !== null) {
    validateDesign(previousDesign);
  }
  return {
    validatedRequest: {
      requestText: requestText,
      previousDesign: previousDesign,
    },
  };
}

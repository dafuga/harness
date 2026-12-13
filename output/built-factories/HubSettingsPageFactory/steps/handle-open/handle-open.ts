export async function executeHandleOpen(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("MALFORMED_REQUEST: input must be an object containing open");
  }
  if (!("open" in input)) {
    fail("MALFORMED_REQUEST: missing required input open");
  }
  const open = (input as Record<string, unknown>).open;
  let openRequest: Record<string, unknown>;
  if (typeof open === "boolean") {
    openRequest = { open };
  } else if (typeof open === "string") {
    if (open.trim().length === 0) {
      fail("MALFORMED_REQUEST: open must not be an empty string");
    }
    openRequest = { open };
  } else if (open !== null && typeof open === "object" && !Array.isArray(open)) {
    const record = open as Record<string, unknown>;
    if (Object.keys(record).length === 0) {
      fail("MALFORMED_REQUEST: open must not be an empty object");
    }
    openRequest = { ...record };
  } else {
    fail("MALFORMED_REQUEST: open must be a boolean, a non-empty string, or a non-empty object");
  }
  return { openRequest };
}

export async function executeLoadCount4(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error & { code: string } => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("MALFORMED_REQUEST", "input must be an object");
  }
  if (!("projects" in input) || input.projects === undefined || input.projects === null) {
    throw makeError("MALFORMED_REQUEST", "projects is required");
  }
  const projects: unknown = input.projects;
  if (!Array.isArray(projects)) {
    throw makeError("MALFORMED_REQUEST", "projects must be an array");
  }
  let count = 0;
  for (const item of projects) {
    if (item !== null && typeof item === "object" && !Array.isArray(item) && "authorized" in (item as Record<string, unknown>)) {
      if ((item as Record<string, unknown>).authorized === true) {
        count += 1;
      }
    } else {
      count += 1;
    }
  }
  if (!Number.isInteger(count) || count < 0) {
    throw makeError("UNEXPECTED_COUNT", "unexpected projects count");
  }
  return { count };
}

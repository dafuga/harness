export async function executeHandleAppearance(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const err = new Error("MALFORMED_REQUEST: appearance is required and must be a non-empty value") as Error & { code: string };
    err.code = "MALFORMED_REQUEST";
    throw err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail();
  }
  const appearance = (input as Record<string, unknown>)["appearance"];
  if (appearance === undefined || appearance === null) {
    fail();
  }
  if (typeof appearance === "string" && appearance.trim() === "") {
    fail();
  }
  if (typeof appearance !== "string" && typeof appearance !== "object") {
    fail();
  }
  if (Array.isArray(appearance) && appearance.length === 0) {
    fail();
  }
  if (typeof appearance === "object" && !Array.isArray(appearance) && Object.keys(appearance as Record<string, unknown>).length === 0) {
    fail();
  }
  let appearanceRequest: unknown;
  try {
    appearanceRequest = typeof appearance === "object" ? JSON.parse(JSON.stringify(appearance)) : appearance;
  } catch {
    fail();
  }
  return { appearanceRequest };
}

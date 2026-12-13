export async function executeLoadSharePaletteDraft(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error("MALFORMED_REQUEST: sharePaletteDraft is required") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) fail();
  if (!Object.prototype.hasOwnProperty.call(input, "sharePaletteDraft")) fail();
  const draft = input["sharePaletteDraft"];
  if (draft === undefined || draft === null) fail();
  const clone = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clone);
    if (value !== null && typeof value === "object") {
      const out: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(value as Record<string, unknown>)) out[key] = clone(entry);
      return out;
    }
    return value;
  };
  return { sharePaletteDraftResult: clone(draft) };
}

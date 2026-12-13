export async function executeLoadValue(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || !("value" in input) || input["value"] === undefined) {
    const error = new Error("MALFORMED_REQUEST: missing required input 'value'") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  }
  return { devicesValue: input["value"] };
}

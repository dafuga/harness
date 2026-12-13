export async function executeLoadLightMode(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (input === null || typeof input !== "object" || input.lightMode === undefined) {
    const error = new Error("MALFORMED_REQUEST") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  }
  return { lightModeValue: input.lightMode };
}

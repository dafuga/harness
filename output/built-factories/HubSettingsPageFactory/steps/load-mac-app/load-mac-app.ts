export async function executeLoadMacApp(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const macApp = input?.macApp;
  const isValid =
    (typeof macApp === "string" && macApp.trim().length > 0) ||
    (typeof macApp === "object" && macApp !== null && !Array.isArray(macApp) && Object.keys(macApp as Record<string, unknown>).length > 0);
  if (!isValid) {
    const error = new Error("MALFORMED_REQUEST: macApp is required") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  }
  return {
    macAppValue: {
      method: "GET",
      path: "/api/project-overview",
      macApp,
    },
  };
}

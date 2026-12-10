function makeError(code: string, message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}

export async function executeRunModuleUnitTests(input: Record<string, unknown>, deps: { "module-tests": (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object") {
    throw makeError("INVALID_BUILD_REQUEST", "ui-part-code is missing");
  }
  if (input["cancelled"] === true || input["build-cancelled"] === true) {
    throw makeError("BUILD_CANCELLED", "Build cancelled");
  }
  const part = input["ui-part-code"];
  if (typeof part !== "string" || part.trim() === "") {
    throw makeError("INVALID_BUILD_REQUEST", "ui-part-code is missing");
  }
  const invoke = deps && deps["module-tests"];
  if (typeof invoke !== "function") {
    throw makeError("TEST_FACTORY_FAILED", "ModuleUnitTestFactory is unavailable");
  }
  let result: Record<string, unknown>;
  try {
    result = await invoke("invoke", { part });
  } catch (caught) {
    const code = (caught as (Error & { code?: unknown }) | null)?.code;
    if (code === "MODULE_UNIT_TESTS_FAILED" || code === "TEST_FACTORY_FAILED" || code === "BUILD_CANCELLED" || code === "INVALID_BUILD_REQUEST") {
      throw caught;
    }
    const message = caught instanceof Error ? caught.message : "ModuleUnitTestFactory failed";
    throw makeError("TEST_FACTORY_FAILED", message);
  }
  if (!result || typeof result !== "object") {
    throw makeError("TEST_FACTORY_FAILED", "ModuleUnitTestFactory returned no result");
  }
  if (result["ok"] === false || result["passed"] === false) {
    throw makeError("MODULE_UNIT_TESTS_FAILED", "Module unit tests failed; returning module to code-part for rework");
  }
  if (result["ok"] !== true && result["passed"] !== true) {
    throw makeError("TEST_FACTORY_FAILED", "ModuleUnitTestFactory returned no pass result");
  }
  return { "module-test-result": result };
}

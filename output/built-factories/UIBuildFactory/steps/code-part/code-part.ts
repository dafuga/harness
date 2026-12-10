export async function executeCodePart(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const error = new Error("INVALID_BUILD_REQUEST") as Error & { code: string };
    error.code = "INVALID_BUILD_REQUEST";
    throw error;
  }
  const waveWork = input["wave-work"];
  const preparedTargets = input["prepared-targets"];
  const judgeRows = input["judge-rows"];
  if (!waveWork || typeof waveWork !== "object" || Array.isArray(waveWork) || !Array.isArray(preparedTargets) || !Array.isArray(judgeRows)) {
    const error = new Error("INVALID_BUILD_REQUEST") as Error & { code: string };
    error.code = "INVALID_BUILD_REQUEST";
    throw error;
  }
  const reply = await deps.model({
    prompt: "Code one UI part for the UI build factory after reserving spend for the part. Use the wave-work, prepared-targets, and judge-rows facts to code the next queued UI part (shell, dashboard, or settings) for the prepared target and return the ui-part-code output.",
    facts: {
      "wave-work": waveWork,
      "prepared-targets": preparedTargets,
      "judge-rows": judgeRows
    }
  });
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    const error = new Error("INVALID_BUILD_REQUEST") as Error & { code: string };
    error.code = "INVALID_BUILD_REQUEST";
    throw error;
  }
  const record = reply as Record<string, unknown>;
  let value: unknown = undefined;
  let found = false;
  if (Object.prototype.hasOwnProperty.call(record, "ui-part-code")) {
    value = record["ui-part-code"];
    found = true;
  } else {
    const nestedKeys = ["output", "outputs", "result"];
    for (const key of nestedKeys) {
      const nested = record[key];
      if (nested && typeof nested === "object" && !Array.isArray(nested) && Object.prototype.hasOwnProperty.call(nested, "ui-part-code")) {
        value = (nested as Record<string, unknown>)["ui-part-code"];
        found = true;
        break;
      }
    }
  }
  if (!found) {
    const errorValue = record["error"];
    if (typeof errorValue === "string" && errorValue.length > 0) {
      const error = new Error(errorValue) as Error & { code: string };
      error.code = errorValue;
      throw error;
    }
    const error = new Error("INVALID_BUILD_REQUEST") as Error & { code: string };
    error.code = "INVALID_BUILD_REQUEST";
    throw error;
  }
  if (typeof value !== "string" && (typeof value !== "object" || value === null)) {
    const error = new Error("INVALID_BUILD_REQUEST") as Error & { code: string };
    error.code = "INVALID_BUILD_REQUEST";
    throw error;
  }
  return { "ui-part-code": value };
}

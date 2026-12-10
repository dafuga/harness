export async function executePlanShared(input: Record<string, unknown>, deps: { tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, detail?: string): Error & { code: string } => {
    const err = new Error(detail ? code + ": " + detail : code) as Error & { code: string };
    err.code = code;
    return err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_INPUTS", "input must be an object");
  }
  const required = ["element-inventory", "section-plan", "shared-library-index"];
  for (const key of required) {
    const value = input[key];
    const isMissing = value === undefined || value === null || (typeof value === "string" && value.trim().length === 0) || (Array.isArray(value) && value.length === 0) || (typeof value === "object" && !Array.isArray(value) && Object.keys(value as Record<string, unknown>).length === 0) || (typeof value !== "string" && typeof value !== "object");
    if (isMissing) {
      throw makeError("INVALID_INPUTS", "missing or empty " + key);
    }
  }
  const facts: Record<string, unknown> = {};
  for (const entry of Object.entries(input)) {
    if (entry[0] !== "$model") {
      facts[entry[0]] = entry[1];
    }
  }
  const prompt = "PlanShared: plan the shared components used across sections, matched against the shared library. Use element-inventory, section-plan, and shared-library-index to produce shared-plan. Match each repeated element to a library component where possible, note composition or gaps where no match exists, and return shared-plan as the only output field.";
  const reply = await deps.model({ prompt: prompt, facts: facts });
  if (!reply || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("VALIDATION_FAILED", "model reply must be an object");
  }
  const record = reply as Record<string, unknown>;
  const allowedCodes = ["INVALID_INPUTS", "DESIGN_NOT_APPROVED", "VALIDATION_FAILED", "BUDGET_CAP_REACHED", "LOCAL_WRITE_FAILED"];
  const errorValue = record["error"];
  if (errorValue !== undefined && errorValue !== null && errorValue !== "" && errorValue !== false) {
    let code = "VALIDATION_FAILED";
    let detail = "model reply reported an error";
    if (typeof errorValue === "string") {
      detail = errorValue;
      if (allowedCodes.indexOf(errorValue) >= 0) {
        code = errorValue;
      }
      const reasonValue = record["reason"];
      if (typeof reasonValue === "string" && reasonValue.length > 0) {
        detail = reasonValue;
      }
    } else if (typeof errorValue === "object") {
      const errorRecord = errorValue as Record<string, unknown>;
      const innerCode = errorRecord["code"];
      if (typeof innerCode === "string" && allowedCodes.indexOf(innerCode) >= 0) {
        code = innerCode;
      }
      const innerMessage = errorRecord["message"];
      if (typeof innerMessage === "string" && innerMessage.length > 0) {
        detail = innerMessage;
      }
    }
    throw makeError(code, detail);
  }
  if (record["refused"] === true) {
    throw makeError("DESIGN_NOT_APPROVED", "model refused the request");
  }
  const statusKeys = ["status", "state", "decision", "outcome", "action"];
  for (const statusKey of statusKeys) {
    const statusValue = record[statusKey];
    if (typeof statusValue === "string") {
      const normalized = statusValue.trim().toLowerCase();
      if (normalized === "refused" || normalized === "rejected" || normalized === "denied" || normalized === "not-approved" || normalized === "not_approved" || normalized === "design-not-approved" || normalized === "design_not_approved" || normalized === "refusal") {
        throw makeError("DESIGN_NOT_APPROVED", statusValue);
      }
    }
  }
  if (record["approved"] === false || record["design-approved"] === false || record["designApproved"] === false) {
    throw makeError("DESIGN_NOT_APPROVED", "design is not approved");
  }
  let source: Record<string, unknown> = record;
  const nested = record["outputs"];
  if (nested && typeof nested === "object" && !Array.isArray(nested)) {
    const nestedRecord = nested as Record<string, unknown>;
    if ("shared-plan" in nestedRecord || "sharedPlan" in nestedRecord || "shared_plan" in nestedRecord) {
      source = nestedRecord;
    }
  }
  let sharedPlan: unknown = undefined;
  let hasSharedPlan = true;
  if ("shared-plan" in source) {
    sharedPlan = source["shared-plan"];
  } else if ("sharedPlan" in source) {
    sharedPlan = source["sharedPlan"];
  } else if ("shared_plan" in source) {
    sharedPlan = source["shared_plan"];
  } else {
    hasSharedPlan = false;
  }
  if (!hasSharedPlan || sharedPlan === undefined || sharedPlan === null || (typeof sharedPlan === "string" && sharedPlan.trim().length === 0) || (Array.isArray(sharedPlan) && sharedPlan.length === 0) || (typeof sharedPlan === "object" && !Array.isArray(sharedPlan) && Object.keys(sharedPlan as Record<string, unknown>).length === 0) || (typeof sharedPlan !== "string" && typeof sharedPlan !== "object")) {
    throw makeError("VALIDATION_FAILED", "model reply missing shared-plan");
  }
  return { "shared-plan": sharedPlan };
}

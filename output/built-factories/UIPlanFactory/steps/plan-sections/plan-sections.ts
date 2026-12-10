export async function executePlanSections(input: Record<string, unknown>, deps: { ai: { call: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const OUTPUT_KEY = "plan-sections output: page main sections";
  function makeError(code: string, message: string): Error {
    const err = new Error(code + ": " + message) as Error & { code: string };
    err.code = code;
    return err;
  }
  function isSubstantive(value: unknown): boolean {
    if (typeof value === "string") return value.trim().length > 0;
    if (Array.isArray(value)) return value.length > 0;
    if (value !== null && typeof value === "object") return Object.keys(value as Record<string, unknown>).length > 0;
    return false;
  }
  function flagIsTrue(value: unknown, names: string[]): boolean {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
    const obj = value as Record<string, unknown>;
    for (const name of names) {
      if (obj[name] === true) return true;
    }
    return false;
  }
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_INPUT", "input must be an object containing infer-data output, artboard context, DOM element inventory, and rework feedback");
  }
  const inferData = input["infer-data output"];
  const artboard = input["artboard context"];
  const domInventory = input["DOM element inventory"];
  const reworkFeedback = input["rework feedback"];
  if (!isSubstantive(inferData) || !isSubstantive(artboard) || !isSubstantive(domInventory)) {
    throw makeError("INVALID_INPUT", "infer-data output, artboard context, and DOM element inventory must be present and non-empty");
  }
  if (reworkFeedback !== undefined && reworkFeedback !== null && typeof reworkFeedback !== "string" && typeof reworkFeedback !== "object") {
    throw makeError("INVALID_INPUT", "rework feedback must be text or structured feedback when provided");
  }
  const disallowedNames = ["disallowed", "disallowedFlag", "isDisallowed"];
  if (flagIsTrue(input, disallowedNames) || flagIsTrue(inferData, disallowedNames) || flagIsTrue(artboard, disallowedNames)) {
    throw makeError("DISALLOWED_FLAG", "a disallowed flag is present in the supplied inputs");
  }
  const artboardObj = artboard !== null && typeof artboard === "object" && !Array.isArray(artboard) ? (artboard as Record<string, unknown>) : null;
  if (flagIsTrue(artboard, ["designNotApproved", "notApproved"]) || (artboardObj !== null && (artboardObj["designApproved"] === false || artboardObj["approved"] === false))) {
    throw makeError("DESIGN_NOT_APPROVED", "artboard context does not carry an approved design");
  }
  if (typeof deps.model !== "function") {
    throw makeError("AI_VALIDATION_FAILED", "model access is unavailable");
  }
  const prompt = [
    "Plan the main sections of the page using infer-data output and artboard context.",
    "Use the DOM element inventory to ground the section order in elements present on the page.",
    "Use rework feedback, when provided, to revise a previously refused or weak section plan instead of repeating it.",
    "Return one field named \"plan-sections output: page main sections\" with sections listed in page order, each with a short purpose and key content.",
    "Keep the plan to main sections only, in reading order, aligned to the approved artboard.",
    "AI ladder starting on muse-ember-1.1."
  ].join("\n");
  const reply = await deps.model({ prompt: prompt, facts: input });
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("AI_VALIDATION_FAILED", "model reply must be an object containing the page main sections");
  }
  const sections = (reply as Record<string, unknown>)[OUTPUT_KEY];
  if (!isSubstantive(sections)) {
    throw makeError("AI_VALIDATION_FAILED", "model reply is missing a non-empty page main sections value");
  }
  return { "plan-sections output: page main sections": sections };
}
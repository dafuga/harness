const OUTPUT_KEY = "plan-sections output: page main sections";

type Section = { id: string; title: string; content: string };

function parseLegacySections(value: string): Section[] | null {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
  if (lines.length === 0) return null;
  const parsed: Section[] = [];
  for (const line of lines) {
    const match = /^(\d+)[.)]\s+(.+?)\s+-\s+(.+)$/.exec(line);
    if (match) {
      const expected = parsed.length + 1;
      if (Number(match[1]) !== expected) return null;
      const title = match[2].trim().replace(/\*\*/g, "");
      if (!title) return null;
      parsed.push({ id: "section-" + String(expected), title: title, content: match[3].trim() });
    } else if (parsed.length === 0 || /^\d+[.)]\s+/.test(line)) {
      return null;
    } else {
      parsed[parsed.length - 1].content = parsed[parsed.length - 1].content + "\n" + line;
    }
  }
  return parsed;
}

export async function executePlanSections(input: Record<string, unknown>, deps: { ai: { call: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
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
  const artboard = input["artboard context"] ?? input["artboard captures"];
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
    "Return valid JSON only (no prose) with one field named \"plan-sections output: page main sections\" containing a non-empty array of structured section objects: [{\"id\": string, \"title\": string, \"content\": string}].",
    "Include componentName and sharedDependencies (an array of exact shared names) with each section. Provide a repository-relative .svelte path for new components. Use only a verified existing path for reuse. Preserve supplied test, rows and hash.",
    ...(input.applicationScope ? [
      "Use every exact applicationScope.targetPaths file once as a section path. Match componentName to its filename stem.",
      "Explain how the first target mounts through the existing entry using applicationScope.mount. Never generate the entry or route.",
      "Limit each section to the supplied data and actions. Describe missing seams, and require a navigation check through the real entry."
    ] : []),
    "Keep the plan to main sections only, in reading order, aligned to the approved artboard.",
    "AI ladder starting on muse-ember-1.1."
  ].join("\n");
  const reply = await deps.model({ prompt: prompt, facts: { ...input, "artboard context": artboard } });
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) {
    throw makeError("E_CHECK_FAILED", "model reply must be a structured JSON object containing the page main sections");
  }
  const sections = (reply as Record<string, unknown>)[OUTPUT_KEY];
  if (typeof sections === "string") {
    const legacy = parseLegacySections(sections);
    if (legacy === null) {
      throw makeError("E_CHECK_FAILED", "plan-sections must return structured JSON sections (array or object), not plain prose");
    }
    return { [OUTPUT_KEY]: legacy };
  }
  if (!isSubstantive(sections)) {
    throw makeError("E_CHECK_FAILED", "model reply is missing a non-empty structured page main sections value");
  }
  return { [OUTPUT_KEY]: sections };
}
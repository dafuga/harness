export async function executeResolveBuildItem(input: Record<string, unknown>, deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const declaredCodes: string[] = [
    "INVALID_REQUEST",
    "ITEM_NOT_FOUND",
    "CAP_EXCEEDED",
    "MODULE_UNIT_TESTS_FAILED",
    "TEST_FACTORY_FAILED",
  ];
  function makeError(code: string, message: string): Error & { code: string } {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    return err;
  }
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw makeError("INVALID_REQUEST", "input must be an object");
  }
  const vrRaw = input["validated-request"];
  if (!vrRaw || typeof vrRaw !== "object" || Array.isArray(vrRaw)) {
    throw makeError("INVALID_REQUEST", "validated-request is missing and must be an object");
  }
  const vr = vrRaw as Record<string, unknown>;
  const itemRaw = Object.prototype.hasOwnProperty.call(input, "item") ? input["item"] : vr["item"];
  const kindRaw = Object.prototype.hasOwnProperty.call(input, "kind") ? input["kind"] : vr["kind"];
  const fromRaw = Object.prototype.hasOwnProperty.call(input, "from") ? input["from"] : vr["from"];
  if (typeof itemRaw !== "string" || itemRaw.trim() === "") {
    throw makeError("INVALID_REQUEST", "item is missing");
  }
  if (typeof kindRaw !== "string" || kindRaw.trim() === "") {
    throw makeError("INVALID_REQUEST", "kind is missing");
  }
  if (typeof fromRaw !== "string" || fromRaw.trim() === "") {
    throw makeError("INVALID_REQUEST", "from is missing");
  }
  const item = itemRaw.trim();
  const kind = kindRaw.trim();
  const from = fromRaw.trim();
  let path = "";
  const pathCandidates: unknown[] = [input["plan-path"], input["planPath"], input["path"], vr["plan-path"], vr["planPath"], vr["path"]];
  for (const candidate of pathCandidates) {
    if (typeof candidate === "string" && candidate.trim() !== "") {
      path = candidate.trim();
      break;
    }
  }
  if (path === "") {
    path = "plans/" + item + ".plan.json";
  }
  if (!deps || typeof deps.fs !== "function") {
    throw makeError("INVALID_REQUEST", "fs dependency is missing");
  }
  let result: Record<string, unknown> = {};
  try {
    result = await deps.fs("read-plan", { path });
  } catch (caught) {
    const codeRaw = caught && typeof caught === "object" ? (caught as { code?: unknown }).code : undefined;
    const messageRaw = caught instanceof Error ? caught.message : String(caught ?? "");
    if (typeof codeRaw === "string" && declaredCodes.includes(codeRaw)) {
      throw makeError(codeRaw, messageRaw !== "" ? messageRaw : codeRaw);
    }
    for (const code of declaredCodes) {
      if (messageRaw.includes(code)) {
        throw makeError(code, messageRaw);
      }
    }
    throw makeError("ITEM_NOT_FOUND", messageRaw !== "" ? messageRaw : "plan not found for item");
  }
  if (!result || typeof result !== "object" || Array.isArray(result)) {
    throw makeError("ITEM_NOT_FOUND", "plan not found for item");
  }
  const contentRaw = result["content"];
  if (typeof contentRaw !== "string" && (typeof contentRaw !== "object" || contentRaw === null)) {
    throw makeError("ITEM_NOT_FOUND", "plan content not found for item");
  }
  if (typeof contentRaw === "string" && contentRaw.trim() === "") {
    throw makeError("ITEM_NOT_FOUND", "plan content is empty for item");
  }
  let planValue: unknown;
  let contentText: string;
  if (typeof contentRaw === "string") {
    contentText = contentRaw;
    const trimmed = contentRaw.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      try {
        planValue = JSON.parse(trimmed) as unknown;
      } catch {
        planValue = contentRaw;
      }
    } else {
      planValue = contentRaw;
    }
  } else {
    planValue = contentRaw;
    contentText = JSON.stringify(contentRaw);
  }
  const resolvedPlan: Record<string, unknown> = {};
  if (planValue !== null && typeof planValue === "object" && !Array.isArray(planValue)) {
    const planObj = planValue as Record<string, unknown>;
    for (const key of Object.keys(planObj)) {
      resolvedPlan[key] = planObj[key];
    }
  }
  resolvedPlan["item"] = item;
  resolvedPlan["kind"] = kind;
  resolvedPlan["from"] = from;
  resolvedPlan["path"] = path;
  resolvedPlan["plan"] = planValue;
  resolvedPlan["content"] = contentText;
  if (Array.isArray(vr["parts"]) && resolvedPlan["parts"] === undefined) {
    resolvedPlan["parts"] = vr["parts"];
  }
  if (typeof vr["coder"] === "string" && resolvedPlan["coder"] === undefined) {
    resolvedPlan["coder"] = vr["coder"];
  }
  if (typeof vr["eye"] === "string" && resolvedPlan["eye"] === undefined) {
    resolvedPlan["eye"] = vr["eye"];
  }
  if (typeof vr["environment"] === "string" && resolvedPlan["environment"] === undefined) {
    resolvedPlan["environment"] = vr["environment"];
  }
  return { "resolved-plan": resolvedPlan };
}
export async function executeReadFilterTasks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const e = new Error(message) as Error & { code: string };
    e.code = code;
    throw e;
  };
  if (!input || typeof input !== "object") return fail("UNAUTHORIZED_TASKS", "Missing required inputs: task-items and settings");
  const rawTasks = input["task-items"] ?? input["taskItems"] ?? input["tasks"];
  const rawSettings = input["settings"] ?? input["setting"];
  if (rawTasks === undefined || rawTasks === null) return fail("UNAUTHORIZED_TASKS", "Missing required input: task-items");
  if (rawSettings === undefined || rawSettings === null) return fail("UNAUTHORIZED_TASKS", "Missing required input: settings");
  let settings: Record<string, unknown> = {};
  if (typeof rawSettings === "string") settings = { scope: rawSettings };
  else if (typeof rawSettings === "object" && !Array.isArray(rawSettings)) settings = rawSettings as Record<string, unknown>;
  else return fail("UNAUTHORIZED_TASKS", "Settings must be an object");
  let items: unknown[] = [];
  let topDuplicateFlag = false;
  if (Array.isArray(rawTasks)) {
    items = rawTasks;
  } else if (typeof rawTasks === "object") {
    const obj = rawTasks as Record<string, unknown>;
    if (obj["authorized"] === false || obj["isAuthorized"] === false || obj["unauthorized"] === true || obj["unauthorizedTasks"] === true) return fail("UNAUTHORIZED_TASKS", "Task items are not authorized");
    if (obj["duplicateOpenQuestion"] === true) topDuplicateFlag = true;
    const arr = obj["items"] ?? obj["tasks"] ?? obj["task-items"] ?? obj["data"];
    if (Array.isArray(arr)) items = arr;
    else if (arr === undefined && (obj["id"] !== undefined || obj["title"] !== undefined)) items = [obj];
    else return fail("UNAUTHORIZED_TASKS", "Task items are missing or unauthorized");
  } else {
    return fail("UNAUTHORIZED_TASKS", "Task items must be a list or an authorized object");
  }
  if (input["duplicateOpenQuestion"] === true || settings["duplicateOpenQuestion"] === true || topDuplicateFlag) return fail("DUPLICATE_OPEN_QUESTION", "Duplicate open question detected");
  for (const it of items) {
    if (it && typeof it === "object" && !Array.isArray(it)) {
      const o = it as Record<string, unknown>;
      if (o["authorized"] === false || o["isAuthorized"] === false || o["unauthorized"] === true) return fail("UNAUTHORIZED_TASKS", "Task items are not authorized");
      if (o["duplicateOpenQuestion"] === true || o["duplicate"] === true) return fail("DUPLICATE_OPEN_QUESTION", "Duplicate open question detected");
    }
  }
  const seen = new Map<string, number>();
  for (const it of items) {
    if (!it || typeof it !== "object" || Array.isArray(it)) continue;
    const o = it as Record<string, unknown>;
    const status = String(o["status"] ?? o["state"] ?? "").toLowerCase().trim();
    const isOpen = status === "" || status === "open" || status === "pending" || status === "active" || status === "unanswered";
    const typeVal = String(o["type"] ?? o["kind"] ?? "").toLowerCase();
    const qRaw = o["question"] ?? o["openQuestion"] ?? o["questionText"];
    const isQ = o["isQuestion"] === true || o["isOpenQuestion"] === true || typeVal.includes("question") || qRaw !== undefined;
    if (isOpen && isQ) {
      const key = String(qRaw ?? o["text"] ?? o["title"] ?? o["questionId"] ?? o["id"] ?? "").trim().toLowerCase();
      if (key) {
        if (seen.has(key)) return fail("DUPLICATE_OPEN_QUESTION", "Duplicate open question detected");
        seen.set(key, 1);
      }
    }
  }
  const normScope = (v: unknown): string => {
    const s = typeof v === "string" ? v.toLowerCase().trim() : "";
    if (!s) return "";
    if (s.includes("personal")) return "personal";
    if (s.includes("both") || s === "all") return "both";
    if (s.includes("work")) return "work";
    return "";
  };
  const mode = String(settings["mode"] ?? settings["listMode"] ?? settings["modeType"] ?? "").toLowerCase().trim();
  const singleListVal = settings["singleList"] ?? settings["single-list"];
  const isSingle = singleListVal === true || typeof singleListVal === "string" || mode === "single-list" || mode === "singlelist" || mode === "single" || mode.includes("single");
  let scope = "";
  if (isSingle) {
    scope = normScope(settings["selectedList"]) || normScope(settings["singleListScope"]) || normScope(settings["list"]) || normScope(settings["listName"]) || normScope(settings["selectedScope"]) || normScope(singleListVal) || normScope(settings["scope"]) || "both";
  } else {
    scope = normScope(settings["scope"]) || normScope(settings["filterScope"]) || normScope(settings["taskScope"]) || normScope(settings["listScope"]) || normScope(settings["selectedScope"]) || normScope(settings["filter"]) || normScope(settings["view"]) || "both";
  }
  const filtered = items.filter((it) => {
    if (scope === "both") return true;
    if (!it || typeof it !== "object") return true;
    const o = it as Record<string, unknown>;
    const cat = normScope(o["scope"]) || normScope(o["category"]) || normScope(o["list"]) || normScope(o["listName"]) || normScope(o["area"]) || normScope(o["bucket"]);
    if (!cat) return true;
    return cat === scope;
  });
  return { "filtered-tasks": filtered };
}

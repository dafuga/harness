export async function executePartitionTasks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  if (!input || typeof input !== "object" || !("filtered-tasks" in input)) {
    fail("DONE_NOT_ELIGIBLE", "filtered-tasks is required");
  }
  const filtered = (input as Record<string, unknown>)["filtered-tasks"];
  if (!Array.isArray(filtered)) {
    fail("DONE_NOT_ELIGIBLE", "filtered-tasks must be an array");
  }
  type SectionId = "important" | "scheduled" | "resolved" | "archived";
  const buckets: Record<SectionId, unknown[]> = {
    important: [],
    scheduled: [],
    resolved: [],
    archived: [],
  };
  const seen = new Set<string>();
  const str = (v: unknown): string =>
    typeof v === "string" ? v.trim().toLowerCase() : "";
  const pick = (
    obj: Record<string, unknown>,
    keys: string[],
  ): unknown => {
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null) return obj[k];
    }
    return undefined;
  };
  const dateMs = (v: unknown): number | null => {
    if (typeof v !== "string" && typeof v !== "number") return null;
    const t = new Date(v as string).getTime();
    return Number.isNaN(t) ? null : t;
  };
  const now = Date.now();
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  for (const raw of filtered as unknown[]) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      fail("UNAUTHORIZED_TASKS", "each task must be an object");
    }
    const task = raw as Record<string, unknown>;
    if (
      task["authorized"] === false ||
      task["isAuthorized"] === false ||
      str(task["permission"]) === "denied" ||
      str(task["access"]) === "denied"
    ) {
      fail("UNAUTHORIZED_TASKS", "task is not authorized");
    }
    const idRaw = pick(task, ["id", "taskId", "task_id"]);
    if (typeof idRaw !== "string" || idRaw.trim() === "") {
      fail("DONE_NOT_ELIGIBLE", "each task requires an id");
    }
    const id = (idRaw as string).trim();
    if (seen.has(id)) {
      fail("DUPLICATE_OPEN_QUESTION", "duplicate task id: " + id);
    }
    seen.add(id);
    const status = str(pick(task, ["status", "state", "taskStatus"]));
    const explicit = str(
      pick(task, ["section", "partition", "category", "bucket"]),
    ).replace(/[^a-z]/g, "");
    const completedMs = dateMs(
      pick(task, [
        "completedAt",
        "resolvedAt",
        "doneAt",
        "completed_at",
        "resolved_at",
        "completionDate",
        "closedAt",
      ]),
    );
    const isResolvedStatus = ["done", "completed", "complete", "resolved", "closed", "finished"].includes(status);
    const isArchivedStatus = ["archived", "archive"].includes(status);
    let section: SectionId;
    if (
      explicit === "important" ||
      explicit === "scheduled" ||
      explicit === "resolved" ||
      explicit === "archived"
    ) {
      section = explicit as SectionId;
      if (section === "resolved" && completedMs !== null && now - completedMs > sevenDays) {
        section = "archived";
      }
    } else if (task["archived"] === true || isArchivedStatus) {
      section = "archived";
    } else if (
      isResolvedStatus ||
      task["resolved"] === true ||
      task["done"] === true ||
      task["completed"] === true
    ) {
      section =
        completedMs !== null && now - completedMs > sevenDays
          ? "archived"
          : "resolved";
    } else if (
      task["important"] === true ||
      task["isImportant"] === true ||
      task["starred"] === true ||
      task["isStarred"] === true ||
      task["flagged"] === true ||
      task["pinned"] === true ||
      task["urgent"] === true
    ) {
      section = "important";
    } else {
      const priority =
        str(task["priority"]) ||
        (typeof task["priority"] === "number" ? String(task["priority"]) : "");
      const scheduledMs = dateMs(
        pick(task, [
          "scheduledAt",
          "scheduledFor",
          "scheduledDate",
          "scheduled_at",
          "dueDate",
          "dueAt",
          "due_at",
          "deadline",
          "remindAt",
          "date",
        ]),
      );
      if (["critical", "urgent", "important", "high", "p0", "p1"].includes(priority)) {
        section = "important";
      } else if (scheduledMs !== null || ["scheduled", "planned", "upcoming"].includes(status)) {
        section = "scheduled";
      } else {
        section = "important";
      }
    }
    buckets[section].push(raw);
  }
  const make = (id: SectionId, title: string, collapsed: boolean) => ({
    id,
    title,
    foldable: true,
    collapsed,
    tasks: buckets[id],
  });
  return {
    sections: [
      make("important", "Important", false),
      make("scheduled", "Scheduled", false),
      make("resolved", "Resolved", true),
      make("archived", "Archived", true),
    ],
  };
}

export async function executePartitionTasks(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };

  if (!input || typeof input !== "object") {
    fail("UNAUTHORIZED_TASKS", "filtered-tasks is required");
  }

  const raw = input["filtered-tasks"] !== undefined ? input["filtered-tasks"] : input["filteredTasks"];
  if (!Array.isArray(raw)) {
    fail("UNAUTHORIZED_TASKS", "filtered-tasks is required and must be an array");
  }

  const tasks = raw as Array<Record<string, unknown>>;

  const getBool = (task: Record<string, unknown>, keys: string[]): boolean | undefined => {
    for (const key of keys) {
      if (typeof task[key] === "boolean") return task[key] as boolean;
    }
    return undefined;
  };

  const getString = (task: Record<string, unknown>, keys: string[]): string => {
    for (const key of keys) {
      const value = task[key];
      if (typeof value === "string" && value.trim().length > 0) return value.trim();
      if (typeof value === "number") return String(value);
    }
    return "";
  };

  const normalize = (value: string): string => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

  // UNAUTHORIZED_TASKS: an explicitly unauthorized task must stop the step.
  for (const task of tasks) {
    if (!task || typeof task !== "object") {
      fail("UNAUTHORIZED_TASKS", "filtered-tasks entries must be objects");
    }
    const authorized = getBool(task, ["authorized", "authorised", "isAuthorized", "isAuthorised"]);
    if (authorized === false) {
      fail("UNAUTHORIZED_TASKS", "filtered-tasks contains an unauthorized task");
    }
    const authText = normalize(getString(task, ["authorization", "authorisation", "access", "permission"]));
    if (authText === "unauthorized" || authText === "not-authorized" || authText === "denied") {
      fail("UNAUTHORIZED_TASKS", "filtered-tasks contains an unauthorized task");
    }
  }

  // DUPLICATE_OPEN_QUESTION: two open tasks carrying the same question.
  const isOpenTask = (task: Record<string, unknown>): boolean => {
    const status = normalize(getString(task, ["status", "state", "stage"]));
    if (["done", "completed", "resolved", "closed", "archived", "cancelled", "canceled"].includes(status)) return false;
    return getBool(task, ["open", "isOpen"]) !== false;
  };

  const seenQuestions = new Map<string, string>();
  for (const task of tasks) {
    if (!isOpenTask(task)) continue;
    const questionId = getString(task, ["questionId", "question_id", "openQuestionId"]);
    const question = getString(task, ["question", "questionText", "openQuestion", "needsAnswerQuestion"]);
    const keys: string[] = [];
    if (questionId) keys.push("id:" + normalize(questionId));
    if (question) keys.push("q:" + normalize(question));
    for (const key of keys) {
      const id = getString(task, ["id"]);
      if (seenQuestions.has(key) && seenQuestions.get(key) !== id) {
        fail("DUPLICATE_OPEN_QUESTION", "filtered-tasks contains a duplicate open question");
      }
      seenQuestions.set(key, id);
    }
  }

  const parseTime = (task: Record<string, unknown>, keys: string[]): number | undefined => {
    for (const key of keys) {
      const value = task[key];
      if (typeof value === "number" && Number.isFinite(value)) return value < 100000000000 ? value * 1000 : value;
      if (typeof value === "string" && value.trim().length > 0) {
        const parsed = Date.parse(value);
        if (!Number.isNaN(parsed)) return parsed;
      }
    }
    return undefined;
  };

  const now = Date.now();
  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;

  type SectionId = "important" | "scheduled" | "resolved" | "archived";
  const buckets: Record<SectionId, Array<Record<string, unknown>>> = {
    important: [],
    scheduled: [],
    resolved: [],
    archived: [],
  };

  for (const task of tasks) {
    const status = normalize(getString(task, ["status", "state", "stage", "phase", "bucket", "section", "category"]));
    const explicitSection = normalize(getString(task, ["sectionId", "section-id"]));
    const flagsArchived = getBool(task, ["archived", "isArchived"]);
    const flagsScheduled = getBool(task, ["scheduled", "isScheduled"]);
    const flagsResolved = getBool(task, ["resolved", "isResolved", "done", "completed", "isDone"]);

    const resolvedTime = parseTime(task, ["resolvedAt", "resolved_at", "completedAt", "completed_at", "closedAt", "closed_at", "doneAt", "done_at", "finishedAt", "updatedAt", "updated_at"]);
    const scheduledTime = parseTime(task, ["scheduledAt", "scheduled_at", "scheduledFor", "plannedAt", "planned_at"]);

    let section: SectionId;

    const isArchivedStatus = status === "archived" || status === "deleted" || explicitSection === "archived";
    const isResolvedStatus = ["resolved", "done", "completed", "complete", "closed", "finished"].includes(status) || flagsResolved === true;
    // A resolved task older than seven days belongs in Archived.
    const resolvedTooOld = resolvedTime !== undefined && now - resolvedTime > sevenDaysMs;

    const isScheduledStatus =
      status === "scheduled" || status === "planned" || status === "future" || explicitSection === "scheduled" || flagsScheduled === true || ((status === "pending" || status === "") && scheduledTime !== undefined && scheduledTime > now);

    const isImportantStatus = [
      "needs-answer", "needsanswer", "needs_answer", "awaiting-answer", "awaitinganswer",
      "ready", "working", "in-progress", "inprogress", "active", "open", "waiting",
      "blocked", "pending-answer", "pending_answer", "ongoing",
    ].includes(status);

    if (isArchivedStatus || flagsArchived === true || (isResolvedStatus && resolvedTooOld)) {
      section = "archived";
    } else if (isResolvedStatus) {
      section = "resolved";
    } else if (isScheduledStatus && !isImportantStatus) {
      section = "scheduled";
    } else if (explicitSection === "scheduled") {
      section = "scheduled";
    } else if (explicitSection === "resolved") {
      section = resolvedTooOld ? "archived" : "resolved";
    } else {
      // Important covers needs-answer, ready, working and waiting tasks,
      // and is the default home for any other open task.
      section = "important";
    }

    buckets[section].push(task);
  }

  const makeSection = (id: SectionId, title: string, note: string) => ({
    id,
    title,
    label: title,
    note,
    foldable: true,
    collapsed: false,
    count: buckets[id].length,
    tasks: buckets[id],
    items: buckets[id],
  });

  const sections = [
    makeSection("important", "Important", "Needs answer, ready, working or waiting"),
    makeSection("scheduled", "Scheduled", "Scheduled for later"),
    makeSection("resolved", "Resolved", "Resolved in the last 7 days"),
    makeSection("archived", "Archived", "Archived or resolved more than 7 days ago"),
  ];

  return { sections };
}

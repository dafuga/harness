export async function executeFormatScheduleRows(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const err = new Error(message) as Error & { code: string };
    err.code = code;
    throw err;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail("READ_FAILED", "Input must be an object containing scheduled-tasks");
  }
  if (!("scheduled-tasks" in input) || input["scheduled-tasks"] === undefined) {
    fail("NO_SCHEDULES", "Missing required input: scheduled-tasks");
  }
  const tasks = input["scheduled-tasks"];
  if (!Array.isArray(tasks)) {
    fail("READ_FAILED", "scheduled-tasks must be an array");
  }
  if (tasks.length === 0) {
    fail("NO_SCHEDULES", "No schedules provided");
  }
  const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const pad = (n: number): string => String(n).padStart(2, "0");
  const formatTime = (cronHour: string, cronMinute: string): string => {
    if (/^\d+$/.test(cronHour) && /^\d+$/.test(cronMinute)) {
      return `${pad(Number(cronHour))}:${pad(Number(cronMinute))}`;
    }
    return "";
  };
  const cadenceFromCron = (cron: string): string => {
    const parts = cron.trim().split(/\s+/);
    if (parts.length !== 5) return `Custom schedule (${cron})`;
    const [minute, hour, dom, month, dow] = parts;
    const time = formatTime(hour, minute);
    const at = time ? ` at ${time}` : "";
    if (minute === "*" && hour === "*") return "Every minute";
    if (hour === "*" && /^\d+$/.test(minute)) return `Hourly at minute ${minute}`;
    if (dow !== "*" && dom === "*" && month === "*") {
      if (/^\d+$/.test(dow)) {
        const name = DAY_NAMES[Number(dow) % 7];
        return `Weekly on ${name}${at}`;
      }
      if (/^\d-\d$/.test(dow)) {
        const [a, b] = dow.split("-").map(Number);
        const names: string[] = [];
        for (let i = a; i <= b; i++) names.push(DAY_NAMES[i % 7]);
        return `Weekly on ${names.join(", ")}${at}`;
      }
      return `Weekly (${dow})${at}`;
    }
    if (dom === "*" && dow === "*" && month === "*") return time ? `Daily at ${time}` : "Daily";
    if (dom !== "*" && dow === "*" && month === "*") return `Monthly on day ${dom}${at}`;
    if (month !== "*" && dom === "*") return `Monthly in month ${month}${at}`;
    if (dom !== "*" && month !== "*") return `Yearly on ${month}/${dom}${at}`;
    return `Custom schedule (${cron})`;
  };
  const formatNextRun = (value: unknown): string => {
    if (typeof value !== "string" || value.trim() === "") {
      fail("READ_FAILED", "Each schedule must have a nextRun timestamp");
    }
    const d = new Date(value as string);
    if (Number.isNaN(d.getTime())) {
      fail("READ_FAILED", `Invalid nextRun timestamp: ${String(value)}`);
    }
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} UTC (${DAY_NAMES[d.getUTCDay()]}, ${months[d.getUTCMonth()]} ${d.getUTCDate()})`;
  };
  const rows: Array<Record<string, unknown>> = tasks.map((raw: unknown, index: number) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      fail("READ_FAILED", `Schedule at index ${index} must be an object`);
    }
    const t = raw as Record<string, unknown>;
    const id = typeof t.id === "string" && t.id.trim() !== "" ? t.id : fail("READ_FAILED", `Schedule at index ${index} is missing id`);
    const name = typeof t.name === "string" && t.name.trim() !== "" ? t.name : (id as string);
    const cron = typeof t.cron === "string" && t.cron.trim() !== "" ? t.cron.trim() : fail("READ_FAILED", `Schedule ${String(id)} is missing cron`);
    const enabled = t.enabled === true;
    const isEnabledSpecified = typeof t.enabled === "boolean";
    if (!isEnabledSpecified) {
      fail("READ_FAILED", `Schedule ${String(id)} is missing enabled flag`);
    }
    const nextRun = t.nextRun;
    const nextRunLabel = formatNextRun(nextRun);
    return {
      id,
      name,
      cron,
      cadence: cadenceFromCron(cron as string),
      nextRun,
      nextRunLabel,
      enabled,
      status: enabled ? "active" : "paused",
    };
  });
  return { "schedule-rows": rows };
}

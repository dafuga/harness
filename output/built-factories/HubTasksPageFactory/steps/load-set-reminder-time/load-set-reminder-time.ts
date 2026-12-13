export async function executeLoadSetReminderTime(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (): never => {
    const error = new Error("MALFORMED_REQUEST: reminder-time-request is missing or malformed") as Error & { code: string };
    error.code = "MALFORMED_REQUEST";
    throw error;
  };
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    fail();
  }
  const raw = input["reminder-time-request"];
  if (raw === undefined || raw === null) {
    fail();
  }
  let reminderTime = "";
  let timezone: string | undefined;
  if (typeof raw === "string") {
    const value = raw.trim();
    if (!value) {
      fail();
    }
    reminderTime = value;
  } else if (typeof raw === "object" && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if (Object.keys(obj).length === 0) {
      fail();
    }
    if (typeof obj["timezone"] === "string" && (obj["timezone"] as string).trim()) {
      timezone = (obj["timezone"] as string).trim();
    }
    const candidate = obj["reminderTime"] ?? obj["reminder_time"] ?? obj["time"] ?? obj["value"];
    if (typeof candidate === "string" && candidate.trim()) {
      reminderTime = candidate.trim();
    } else if (candidate !== undefined) {
      fail();
    } else if (typeof obj["hour"] === "number" && typeof obj["minute"] === "number") {
      const hour = obj["hour"] as number;
      const minute = obj["minute"] as number;
      if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
        fail();
      }
      reminderTime = String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
    } else {
      fail();
    }
  } else {
    fail();
  }
  if (!reminderTime) {
    fail();
  }
  const query: Record<string, unknown> = { reminderTime };
  if (timezone !== undefined) {
    query["timezone"] = timezone;
  }
  const request: Record<string, unknown> = {
    method: "GET",
    path: "/api/hub-personal",
    query,
  };
  return { "reminder-time-api-request": request };
}

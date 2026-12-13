function malformedRequest(message: string): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = "MALFORMED_REQUEST";
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "string" && value.trim().length > 0) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return undefined;
}

function pickBoolean(source: Record<string, unknown>, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === "boolean") {
      return value;
    }
  }
  return undefined;
}

export async function executeLoadLinkCalendar(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw malformedRequest("linkCalendar input must be an object containing linkCalendar.");
  }

  let raw: unknown = input["linkCalendar"];
  if (raw === undefined) {
    raw = input["linkCalendarRequest"];
  }
  if (raw === undefined) {
    const flatKeys = ["calendarId", "calendar_id", "externalCalendarId", "provider", "accountId", "userId", "ownerId", "title", "timezone", "timeZone"];
    if (flatKeys.some((key) => key in input)) {
      raw = input;
    }
  }

  if (typeof raw === "string") {
    const calendarId = raw.trim();
    if (calendarId.length === 0) {
      throw malformedRequest("linkCalendar must not be an empty string.");
    }
    return {
      linkCalendarRequest: {
        type: "linkCalendar",
        operation: "linkCalendar",
        calendarId,
      },
    };
  }

  if (!isRecord(raw)) {
    throw malformedRequest("linkCalendar is required and must be a non-empty string or object.");
  }
  if (Object.keys(raw).length === 0) {
    throw malformedRequest("linkCalendar must not be empty.");
  }
  const hasMeaningfulValue = Object.values(raw).some((value) => value !== undefined && value !== null && value !== "");
  if (!hasMeaningfulValue) {
    throw malformedRequest("linkCalendar must contain at least one meaningful value.");
  }

  const calendarId = pickString(raw, ["calendarId", "calendar_id", "externalCalendarId", "externalId", "id"]);
  const provider = pickString(raw, ["provider", "source", "calendarProvider"]);
  const accountId = pickString(raw, ["accountId", "account_id"]);
  const userId = pickString(raw, ["userId", "user_id", "ownerId", "owner_id", "accountId", "account_id"]);
  const title = pickString(raw, ["title", "name", "calendarName"]);
  const timezone = pickString(raw, ["timezone", "timeZone", "tz"]);
  const syncEnabled = pickBoolean(raw, ["syncEnabled", "sync_enabled", "synced"]);

  const request: Record<string, unknown> = {
    type: "linkCalendar",
    operation: "linkCalendar",
  };
  if (calendarId !== undefined) request["calendarId"] = calendarId;
  if (provider !== undefined) request["provider"] = provider;
  if (accountId !== undefined) request["accountId"] = accountId;
  if (userId !== undefined) request["userId"] = userId;
  if (title !== undefined) request["title"] = title;
  if (timezone !== undefined) request["timezone"] = timezone;
  if (syncEnabled !== undefined) request["syncEnabled"] = syncEnabled;

  for (const [key, value] of Object.entries(raw)) {
    if (value !== undefined && !(key in request)) {
      request[key] = value;
    }
  }

  return { linkCalendarRequest: request };
}

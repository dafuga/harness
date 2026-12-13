// HandleNewReminder: build the POST /api/hub-personal request for a new reminder.
function malformed(message: string): Error {
  const err = new Error(message) as Error & { code: string };
  err.code = "MALFORMED_REQUEST";
  return err;
}

export async function executeHandleNewReminder(
  input: Record<string, unknown>
): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw malformed("Missing newReminder input");
  }

  const newReminder = (input as Record<string, unknown>).newReminder;

  let body: Record<string, unknown>;

  if (typeof newReminder === "string") {
    const text = newReminder.trim();
    if (!text) {
      throw malformed("newReminder must not be empty");
    }
    body = { text };
  } else if (
    newReminder !== null &&
    typeof newReminder === "object" &&
    !Array.isArray(newReminder)
  ) {
    const source = newReminder as Record<string, unknown>;
    const keys = Object.keys(source);
    if (keys.length === 0) {
      throw malformed("newReminder must not be empty");
    }
    const hasContent = keys.some((key) => {
      const value = source[key];
      if (typeof value === "string") return value.trim().length > 0;
      return value !== undefined && value !== null && value !== "";
    });
    if (!hasContent) {
      throw malformed("newReminder must contain content");
    }
    body = { ...source };
  } else {
    throw malformed("newReminder is required and must be a string or an object");
  }

  const newReminderRequest = {
    method: "POST",
    url: "/api/hub-personal",
    path: "/api/hub-personal",
    endpoint: "/api/hub-personal",
    body,
    reminder: body,
  };

  return { newReminderRequest };
}

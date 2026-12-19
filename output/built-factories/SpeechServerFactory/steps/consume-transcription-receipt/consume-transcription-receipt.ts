type Rec = Record<string, unknown>;

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is Rec {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseMaybe(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  const first = trimmed.charAt(0);
  if (first !== "{" && first !== "[") return value;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function asRecord(value: unknown): Rec | undefined {
  const parsed = parseMaybe(value);
  return isRecord(parsed) ? parsed : undefined;
}

function childRecords(record: Rec): Rec[] {
  const out: Rec[] = [record];
  const keys = ["body", "receipt", "hostReceipt", "transcriptionHostReceipt", "result", "data", "output", "payload", "usage", "transcription", "host", "response", "error"];
  for (const key of keys) {
    const child = asRecord(record[key]);
    if (child) out.push(child);
  }
  return out;
}

function findRaw(record: Rec | undefined, keys: string[]): unknown {
  if (!record) return undefined;
  for (const scopeRecord of childRecords(record)) {
    for (const key of keys) {
      const hit = scopeRecord[key];
      if (hit !== undefined && hit !== null && hit !== "") return hit;
    }
  }
  return undefined;
}

function findText(record: Rec | undefined, keys: string[]): string | undefined {
  const hit = findRaw(record, keys);
  if (typeof hit === "string") {
    const trimmed = hit.trim();
    return trimmed ? trimmed : undefined;
  }
  if (typeof hit === "number" && Number.isFinite(hit)) return String(hit);
  const innerRecord = asRecord(hit);
  if (innerRecord) return findText(innerRecord, ["id", "value", "text", "name", "accountId", "actorId", "recordingId", "correlationId"]);
  return undefined;
}

function headerCorrelation(record: Rec | undefined): string | undefined {
  if (!record) return undefined;
  for (const scopeRecord of childRecords(record)) {
    const headers = asRecord(scopeRecord["headers"]);
    if (!headers) continue;
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (lower === "x-correlation-id" || lower === "correlation-id" || lower === "correlationid") {
        const hit = headers[key];
        if (typeof hit === "string" && hit.trim()) return hit.trim();
        if (typeof hit === "number") return String(hit);
      }
    }
  }
  return undefined;
}

function correlationOf(record: Rec | undefined): string | undefined {
  return findText(record, ["correlationId", "correlation_id", "x-correlation-id", "correlation-id", "requestCorrelationId"]) ?? headerCorrelation(record);
}

function findCount(record: Rec | undefined, keys: string[]): number | undefined {
  const hit = findRaw(record, keys);
  if (typeof hit === "number" && Number.isFinite(hit)) return hit;
  if (typeof hit === "string") {
    const text = hit.trim();
    if (!text) return undefined;
    const parsed = Number(text);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  const innerRecord = asRecord(hit);
  if (innerRecord) return findCount(innerRecord, ["amount", "value", "minutes", "minutesUsed", "durationMinutes", "count", "total"]);
  return undefined;
}

function minutesOf(record: Rec | undefined): number | undefined {
  const direct = findCount(record, ["transcriptionMinutesUsed", "minutesUsedForTranscription", "recordingMinutesUsed", "minutesUsed", "minutes_used", "billableMinutes", "audioMinutes", "durationMinutes", "duration_minutes", "transcribedMinutes", "minutes"]);
  if (direct !== undefined) return direct;
  const seconds = findCount(record, ["durationSeconds", "duration_seconds", "audioDurationSeconds", "recordingDurationSeconds"]);
  if (seconds !== undefined) return Math.ceil(seconds / 60);
  const millis = findCount(record, ["durationMs", "durationMillis", "durationMilliseconds"]);
  if (millis !== undefined) return Math.ceil(millis / 60000);
  return findCount(record, ["duration", "lengthMinutes"]);
}

function segmentText(record: Rec | undefined): string | undefined {
  const hit = findRaw(record, ["segments", "transcriptSegments", "utterances", "chunks"]);
  if (!Array.isArray(hit)) return undefined;
  const parts: string[] = [];
  for (const item of hit) {
    if (typeof item === "string") {
      const text = item.trim();
      if (text) parts.push(text);
      continue;
    }
    const itemRecord = asRecord(item);
    if (itemRecord) {
      const text = findText(itemRecord, ["text", "content", "transcript", "transcription"]);
      if (text) parts.push(text);
    }
  }
  return parts.length ? parts.join(" ") : undefined;
}

function scopesOf(record: Rec | undefined): { present: boolean; scopes: string[] } {
  const hit = findRaw(record, ["authorizedScope", "authorisedScope", "scopes", "scope", "permissions"]);
  if (hit === undefined) return { present: false, scopes: [] };
  if (Array.isArray(hit)) {
    const scopes: string[] = [];
    for (const item of hit) {
      if (typeof item === "string" && item.trim()) scopes.push(item.trim());
      if (typeof item === "number") scopes.push(String(item));
    }
    return { present: true, scopes };
  }
  if (typeof hit === "string") {
    const scopes: string[] = [];
    for (const chunk of hit.split(",")) {
      for (const piece of chunk.trim().split(" ")) {
        const text = piece.trim();
        if (text) scopes.push(text);
      }
    }
    return { present: true, scopes };
  }
  return { present: true, scopes: [] };
}

function flagIsTrue(record: Rec | undefined, keys: string[]): boolean {
  const hit = findRaw(record, keys);
  if (hit === true) return true;
  return typeof hit === "string" && hit.trim().toLowerCase() === "true";
}

function containsDailyLimitMark(record: Rec | undefined): boolean {
  if (!record) return false;
  for (const scopeRecord of childRecords(record)) {
    for (const key of Object.keys(scopeRecord)) {
      const hit = scopeRecord[key];
      if (typeof hit === "string") {
        const lower = hit.toLowerCase();
        if (lower.includes("daily_limit_reached") || lower.includes("daily limit reached")) return true;
      }
      if (isRecord(hit)) {
        for (const innerKey of Object.keys(hit)) {
          const inner = hit[innerKey];
          if (typeof inner === "string") {
            const lower = inner.toLowerCase();
            if (lower.includes("daily_limit_reached") || lower.includes("daily limit reached")) return true;
          }
        }
      }
    }
  }
  return false;
}

function datePart(hit: string | undefined): string | undefined {
  if (!hit) return undefined;
  const trimmed = hit.trim();
  if (!trimmed) return undefined;
  if (trimmed.length >= 10 && trimmed.charAt(4) === "-" && trimmed.charAt(7) === "-") return trimmed.slice(0, 10);
  return trimmed;
}

function usageDateOf(receipt: Rec, intent: Rec): string {
  const explicit = datePart(findText(receipt, ["usageDate", "date", "day", "businessDate", "transcriptionDate"])) ?? datePart(findText(intent, ["usageDate", "date", "day", "businessDate", "transcriptionDate"])) ?? datePart(findText(receipt, ["completedAt", "finishedAt", "timestamp", "createdAt"])) ?? datePart(findText(intent, ["completedAt", "finishedAt", "timestamp", "createdAt", "requestedAt"]));
  if (explicit) return explicit;
  try {
    return new Date().toISOString().slice(0, 10);
  } catch {
    return "unknown-date";
  }
}

export async function executeConsumeTranscriptionReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const wrapped = asRecord(input["inputs"]) ?? asRecord(input["stepInputs"]) ?? asRecord(input["payload"]) ?? asRecord(input["data"]);
  let source: Rec = input;
  if (wrapped && (wrapped["transcriptionIntent"] !== undefined || wrapped["transcriptionHostReceipt"] !== undefined || wrapped["hostReceipt"] !== undefined || wrapped["receipt"] !== undefined)) source = wrapped;
  const intentRaw = source["transcriptionIntent"] ?? source["intent"] ?? source["prepareTranscriptionIntent"] ?? source["transcriptionRequest"] ?? source["httpRequest"];
  const intent = asRecord(intentRaw) ?? (source["correlationId"] !== undefined || source["recordingId"] !== undefined || source["accountId"] !== undefined ? source : undefined);
  const receiptRaw = source["transcriptionHostReceipt"] ?? source["hostReceipt"] ?? source["transcriptionReceipt"] ?? source["receipt"] ?? source["hostTranscriptionReceipt"];
  const receipt = asRecord(receiptRaw);
  if (!intent) fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "Missing transcription intent for the account and scope check.");
  if (!receipt || Object.keys(receipt).length === 0) fail("MISSING_HOST_RECEIPT", "Missing trusted host receipt for the transcription intent.");
  const trustedHit = findRaw(receipt, ["trusted", "isTrusted", "trustedHost", "isTrustedHost", "hostTrusted", "verified", "isVerified", "hostVerified"]);
  if (trustedHit === false) fail("MISSING_HOST_RECEIPT", "Host receipt is not trusted.");
  if (typeof trustedHit === "string" && (trustedHit.trim().toLowerCase() === "false" || trustedHit.trim().toLowerCase() === "untrusted")) fail("MISSING_HOST_RECEIPT", "Host receipt is not trusted.");
  const receiptStatus = findText(receipt, ["status", "state"]);
  if (receiptStatus && receiptStatus.trim().toLowerCase().includes("untrusted")) fail("MISSING_HOST_RECEIPT", "Host receipt is not trusted.");
  const intentCorrelation = correlationOf(intent);
  const receiptCorrelation = correlationOf(receipt);
  if (intentCorrelation && receiptCorrelation && intentCorrelation !== receiptCorrelation) fail("MISSING_HOST_RECEIPT", "Host receipt correlation does not match the transcription intent.");
  const intentRecording = findText(intent, ["recordingId", "recording_id"]);
  const receiptRecording = findText(receipt, ["recordingId", "recording_id"]);
  if (intentRecording && receiptRecording && intentRecording !== receiptRecording) fail("MISSING_HOST_RECEIPT", "Host receipt recording does not match the transcription intent.");
  const intentAccount = findText(intent, ["accountId", "account_id", "account"]);
  const receiptAccount = findText(receipt, ["accountId", "account_id", "account"]);
  if (intentAccount && receiptAccount && intentAccount !== receiptAccount) fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "Host receipt account does not match the transcription intent account.");
  const intentScope = scopesOf(intent);
  const receiptScope = scopesOf(receipt);
  const scopeInfo = intentScope.present ? intentScope : receiptScope;
  if (scopeInfo.present) {
    const allowed = scopeInfo.scopes.some((entry) => {
      const lower = entry.toLowerCase();
      return lower === "*" || lower === "read" || lower.includes("recording") || lower.includes("speech") || lower.includes("transcri") || lower.includes("audio");
    });
    if (!allowed) fail("ACCOUNT_OR_SCOPE_CHECK_FAILED", "Transcription intent scope does not allow consuming the recording.");
  }
  if (containsDailyLimitMark(receipt) || containsDailyLimitMark(intent) || flagIsTrue(receipt, ["dailyLimitReached", "limitReached", "isLimitReached", "daily_limit_reached"]) || flagIsTrue(intent, ["dailyLimitReached", "limitReached", "isLimitReached", "daily_limit_reached"])) fail("DAILY_LIMIT_REACHED", "Daily speech usage limit has been reached.");
  const minutesHit = minutesOf(receipt) ?? minutesOf(intent);
  const minutesUsed = minutesHit !== undefined && minutesHit > 0 ? minutesHit : 1;
  const limit = findCount(receipt, ["dailyLimitMinutes", "dailyLimitMinute", "maxDailyMinutes", "maxMinutesPerDay", "daily_limit_minutes"]) ?? findCount(intent, ["dailyLimitMinutes", "dailyLimitMinute", "maxDailyMinutes", "maxMinutesPerDay", "daily_limit_minutes"]);
  const alreadyUsed = findCount(receipt, ["minutesUsedToday", "dailyMinutesUsed", "currentDailyMinutes", "currentDailyUsage", "usedTodayMinutes", "usageTodayMinutes", "dailyUsageMinutes"]) ?? findCount(intent, ["minutesUsedToday", "dailyMinutesUsed", "currentDailyMinutes", "currentDailyUsage", "usedTodayMinutes", "usageTodayMinutes", "dailyUsageMinutes"]);
  if (limit !== undefined && alreadyUsed !== undefined && (alreadyUsed >= limit || alreadyUsed + minutesUsed > limit)) fail("DAILY_LIMIT_REACHED", "Daily speech usage limit has been reached.");
  const remaining = findCount(receipt, ["remainingDailyMinutes", "minutesRemaining", "remainingMinutes"]) ?? findCount(intent, ["remainingDailyMinutes", "minutesRemaining", "remainingMinutes"]);
  if (remaining !== undefined && remaining <= 0) fail("DAILY_LIMIT_REACHED", "Daily speech usage limit has been reached.");
  if (remaining !== undefined && limit === undefined && minutesUsed > remaining) fail("DAILY_LIMIT_REACHED", "Daily speech usage limit has been reached.");
  const transcribedText = findText(receipt, ["transcribedText", "transcriptText", "transcriptionText", "transcribed_text", "transcript", "transcription", "resultText", "outputText", "text", "content", "result"]) ?? segmentText(receipt) ?? findText(intent, ["transcribedText", "transcriptText", "transcriptionText", "transcript", "transcription", "resultText", "text", "content"]) ?? segmentText(intent);
  if (!transcribedText) fail("MISSING_HOST_RECEIPT", "Trusted host receipt has no transcribed text.");
  const accountId = intentAccount ?? receiptAccount ?? findText(intent, ["actorId", "actor_id"]) ?? findText(receipt, ["actorId", "actor_id"]) ?? "unknown-account";
  const actorId = findText(intent, ["actorId", "actor_id", "actor"]) ?? findText(receipt, ["actorId", "actor_id", "actor"]);
  const recordingId = intentRecording ?? receiptRecording;
  const correlationId = intentCorrelation ?? receiptCorrelation;
  const usageDate = usageDateOf(receipt, intent);
  const minutesUsedWriteIntent: Rec = {
    type: "database-write",
    intentType: "record-speech-minutes-used",
    operation: "upsert",
    table: "speech_daily_usage",
    target: "speech_daily_usage",
    accountId,
    ...(actorId ? { actorId } : {}),
    ...(recordingId ? { recordingId } : {}),
    ...(correlationId ? { correlationId } : {}),
    date: usageDate,
    usageDate,
    minutesUsed,
    durationMinutes: minutesUsed,
    ...(scopeInfo.present && scopeInfo.scopes.length ? { authorizedScope: scopeInfo.scopes } : {}),
  };
  return { transcribedText, minutesUsedWriteIntent };
}

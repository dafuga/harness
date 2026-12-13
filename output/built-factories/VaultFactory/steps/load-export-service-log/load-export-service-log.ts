function malformed(message: string): Error {
  const error = new Error(`MALFORMED_REQUEST: ${message}`) as Error & { code: string };
  error.code = "MALFORMED_REQUEST";
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asTrimmedString(value: unknown): string | undefined {
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function pickString(source: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    if (!(key in source)) continue;
    const value = source[key];
    if (value === undefined || value === null) continue;
    const resolved = asTrimmedString(value);
    if (resolved === undefined) {
      throw malformed(`exportServiceLog.${key} must be a non-empty string`);
    }
    return resolved;
  }
  return undefined;
}

function pickPositiveInteger(source: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    if (!(key in source)) continue;
    const value = source[key];
    if (value === undefined || value === null) continue;
    let numeric: number;
    if (typeof value === "number") {
      numeric = value;
    } else if (typeof value === "string" && value.trim().length > 0) {
      numeric = Number(value.trim());
    } else {
      throw malformed(`exportServiceLog.${key} must be a positive integer`);
    }
    if (!Number.isFinite(numeric) || numeric <= 0 || !Number.isInteger(numeric)) {
      throw malformed(`exportServiceLog.${key} must be a positive integer`);
    }
    return numeric;
  }
  return undefined;
}

function pickTimeValue(source: Record<string, unknown>, keys: string[]): string | number | undefined {
  for (const key of keys) {
    if (!(key in source)) continue;
    const value = source[key];
    if (value === undefined || value === null) continue;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.length === 0) throw malformed(`exportServiceLog.${key} must be a non-empty string`);
      return trimmed;
    }
    if (typeof value === "number" && Number.isFinite(value)) return value;
    throw malformed(`exportServiceLog.${key} must be a string or number`);
  }
  return undefined;
}

export async function executeLoadExportServiceLog(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw malformed("input must be an object containing exportServiceLog");
  }
  if (!("exportServiceLog" in input) || input.exportServiceLog === undefined || input.exportServiceLog === null) {
    throw malformed("exportServiceLog is required");
  }
  const raw = input.exportServiceLog;

  if (typeof raw === "string") {
    const identifier = raw.trim();
    if (identifier.length === 0) throw malformed("exportServiceLog must not be empty");
    const exportServiceLogRequest: Record<string, unknown> = {
      type: "exportServiceLog",
      kind: "exportServiceLog",
      action: "exportServiceLog",
      serviceId: identifier,
      serviceName: identifier,
      format: "text",
    };
    return { exportServiceLogRequest };
  }

  if (!isRecord(raw)) {
    throw malformed("exportServiceLog must be a non-empty string or an object");
  }
  if (Object.keys(raw).length === 0) {
    throw malformed("exportServiceLog must not be empty");
  }

  const scalarKeys = [
    "serviceId", "service_id", "id", "serviceName", "service_name", "name", "service", "unit", "serviceUnit",
    "path", "logPath", "log_path", "file", "filePath",
    "format", "outputFormat", "output_format", "level", "logLevel",
    "since", "start", "from", "until", "end", "to",
    "tail", "limit", "maxLines", "max_lines", "lines",
  ];
  for (const key of scalarKeys) {
    if (!(key in raw)) continue;
    const value = raw[key];
    if (value === undefined || value === null) continue;
    if (typeof value === "object" || typeof value === "boolean" || typeof value === "function") {
      throw malformed(`exportServiceLog.${key} must be a scalar value`);
    }
  }

  const serviceId = pickString(raw, ["serviceId", "service_id", "serviceUnit", "unit", "id"]);
  const serviceName = pickString(raw, ["serviceName", "service_name", "name", "service"]);
  const logPath = pickString(raw, ["logPath", "log_path", "path", "filePath", "file"]);
  const formatValue = pickString(raw, ["format", "outputFormat", "output_format"]);
  const level = pickString(raw, ["level", "logLevel"]);
  const maxLines = pickPositiveInteger(raw, ["maxLines", "max_lines", "limit", "tail", "lines"]);
  const since = pickTimeValue(raw, ["since", "start", "from"]);
  const until = pickTimeValue(raw, ["until", "end", "to"]);

  const identifier = serviceId ?? serviceName;
  const hasAnyData = identifier !== undefined || logPath !== undefined || maxLines !== undefined || formatValue !== undefined || since !== undefined || until !== undefined || level !== undefined;
  // Preserve caller fields while deriving a typed request. An object carrying only
  // unrelated fields still carries caller data, so copy it through; only a wholly
  // empty object (handled above) is malformed.
  void hasAnyData;

  const exportServiceLogRequest: Record<string, unknown> = {
    ...raw,
    type: "exportServiceLog",
    kind: "exportServiceLog",
    action: "exportServiceLog",
  };
  if (identifier !== undefined) {
    if (exportServiceLogRequest.serviceId === undefined) exportServiceLogRequest.serviceId = identifier;
    if (exportServiceLogRequest.serviceName === undefined) exportServiceLogRequest.serviceName = serviceName ?? identifier;
  }
  if (logPath !== undefined && exportServiceLogRequest.logPath === undefined) exportServiceLogRequest.logPath = logPath;
  exportServiceLogRequest.format = formatValue ?? (typeof raw.format === "string" && raw.format.trim().length > 0 ? raw.format.trim() : "text");
  if (maxLines !== undefined) exportServiceLogRequest.maxLines = maxLines;
  if (level !== undefined && exportServiceLogRequest.level === undefined) exportServiceLogRequest.level = level;
  if (since !== undefined && exportServiceLogRequest.since === undefined) exportServiceLogRequest.since = since;
  if (until !== undefined && exportServiceLogRequest.until === undefined) exportServiceLogRequest.until = until;

  return { exportServiceLogRequest };
}

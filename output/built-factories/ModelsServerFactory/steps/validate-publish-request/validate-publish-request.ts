export async function executeValidatePublishRequest(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!Object.prototype.hasOwnProperty.call(input, "caller identity")) {
    throw Object.assign(new Error("Missing caller identity"), { code: "UNAUTHORIZED" });
  }
  if (!Object.prototype.hasOwnProperty.call(input, "publish request")) {
    throw Object.assign(new Error("Missing publish request"), { code: "INVALID_PAYLOAD" });
  }

  const identity = input["caller identity"];
  const authorized = identity === true || (
    typeof identity === "object" && identity !== null &&
    (identity as Record<string, unknown>).authorized === true
  );
  if (!authorized) {
    throw Object.assign(new Error("Caller is unauthorized"), { code: "UNAUTHORIZED" });
  }

  const request = input["publish request"];
  if (typeof request !== "object" || request === null || Array.isArray(request)) {
    throw Object.assign(new Error("Invalid publish payload"), { code: "INVALID_PAYLOAD" });
  }
  const payload = request as Record<string, unknown>;
  if (typeof payload.model !== "string" || payload.model.trim() === "" ||
      typeof payload.version !== "string" || payload.version.trim() === "" ||
      !Object.prototype.hasOwnProperty.call(payload, "artifact")) {
    throw Object.assign(new Error("Invalid publish payload"), { code: "INVALID_PAYLOAD" });
  }

  return { "publish intent or rejection": {
    status: "publish_intent",
    model: payload.model,
    version: payload.version,
    artifact: payload.artifact
  } };
}
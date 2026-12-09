export async function executeDrawFactory(input: Record<string, unknown>, deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>>; tools: Record<string, (input: Record<string, unknown>) => Promise<Record<string, unknown>>>; model: (request: { prompt: string; facts: Record<string, unknown> }) => Promise<Record<string, unknown>> }): Promise<Record<string, unknown>> {
  const makeError = (code: string, message: string): Error => {
    const e = new Error(message) as Error & { code?: string };
    e.code = code;
    return e;
  };
  const isPlainObject = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  const errCode = (err: unknown): string =>
    err && typeof (err as { code?: unknown }).code === "string" ? (err as { code: string }).code : "";
  const errMsg = (err: unknown): string =>
    err && (err as Error).message ? (err as Error).message : String(err);

  const facts: Record<string, unknown> = {
    "checked-brief": input["checked-brief"],
    "factory-spec-schema": input["factory-spec-schema"],
  };

  const prompt = [
    "You are drawing factory.json for a new factory.",
    "Read the checked brief and the factory spec schema in the facts.",
    "Produce one JSON object that follows factory.json v1 exactly (schemaVersion 1).",
    "Required top-level fields: schemaVersion, name, summary, context, budget, permissions, steps, interface, states, flows, failures, data.",
    "Every ai step carries ai.model, ai.effort, ai.fallbackOrder, ai.promptFile, ai.tools, ai.spendCap, ai.timeoutMs and ai.validationCheck.",
    "Every step has id, summary, kind, inputs, outputs, placement and mock; code steps list any outsideActions, which must also appear in permissions.",
    "Use only names, steps and data that come from the checked brief; do not invent unrelated ones.",
    "Reply with an object whose field \"factory.json\" holds the factory.json JSON object. Do not use tools. Do not add prose.",
  ].join("\n");

  let reply: Record<string, unknown>;
  try {
    reply = await deps.model({ prompt, facts });
  } catch (err) {
    if (errCode(err)) throw err;
    throw makeError("E_MODEL_FAILED", "Model call failed: " + errMsg(err));
  }

  if (!isPlainObject(reply)) {
    throw makeError("E_OUTPUT_NOT_JSON_OBJECT", "Model reply is not a JSON object.");
  }

  let candidate: unknown;
  if (Object.prototype.hasOwnProperty.call(reply, "factory.json")) {
    candidate = reply["factory.json"];
  } else if (Object.prototype.hasOwnProperty.call(reply, "schemaVersion")) {
    candidate = reply;
  } else {
    throw makeError("E_OUTPUT_NOT_JSON_OBJECT", "Model reply has no factory.json field.");
  }

  if (typeof candidate === "string") {
    try {
      candidate = JSON.parse(candidate);
    } catch (_e) {
      throw makeError("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not valid JSON.");
    }
  }

  if (!isPlainObject(candidate)) {
    throw makeError("E_OUTPUT_NOT_JSON_OBJECT", "factory.json is not a JSON object.");
  }

  const factory = candidate;
  let content: string;
  try {
    content = JSON.stringify(factory, null, 2);
  } catch (_e) {
    throw makeError("E_OUTPUT_NOT_JSON_OBJECT", "factory.json cannot be serialized.");
  }

  try {
    await deps.fs("write-design-dir", { path: "factory.json", content });
  } catch (err) {
    throw makeError("E_DESIGN_DIR_WRITE_FAILED", "Could not write factory.json: " + errMsg(err));
  }

  return { "factory.json": factory };
}
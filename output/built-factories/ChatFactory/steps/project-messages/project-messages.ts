type Ctx = {
  ids: Set<string>;
  account?: string;
  agent?: string;
  task?: string;
  item?: string;
  instance?: string;
  label: string;
};

type CodedError = Error & {
  code: string;
  "unsent-text"?: unknown;
  unsentText?: unknown;
};

const DECLARED: string[] = ["SEND_FAILED", "MISSING_SENT_RECEIPT", "CROSS_CONTEXT_RELAY"];

function fail(code: string, message: string, unsent?: unknown): never {
  const err = new Error(code + ": " + message) as CodedError;
  err.code = code;
  if (unsent !== undefined) {
    err["unsent-text"] = unsent;
    err.unsentText = unsent;
  }
  throw err;
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function pickStr(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.length > 0) return v;
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
  }
  return undefined;
}

function stableId(prefix: string, seed: string): string {
  let h = 0x811c9dc5;
  h ^= seed.length;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return prefix + "-" + (h >>> 0).toString(16).padStart(8, "0");
}

function buildContext(target: unknown): Ctx {
  const ctx: Ctx = { ids: new Set<string>(), label: "" };
  if (typeof target === "string" && target.length > 0) {
    ctx.ids.add(target);
    ctx.label = target;
    return ctx;
  }
  if (isRecord(target)) {
    ctx.account = pickStr(target, ["accountId", "account", "account_id"]);
    ctx.agent = pickStr(target, ["agentId", "agent", "agent_id"]);
    ctx.task = pickStr(target, ["taskId", "task", "task_id"]);
    ctx.item = pickStr(target, ["itemId", "item", "item_id"]);
    ctx.instance = pickStr(target, ["instanceId", "instance", "instance_id"]);
    const idKeys = ["id", "agentId", "taskId", "itemId", "instanceId", "accountId", "agent", "task", "item", "instance", "account", "ref"];
    for (const k of idKeys) {
      const v = pickStr(target, [k]);
      if (v !== undefined) ctx.ids.add(v);
    }
    ctx.label = pickStr(target, ["id", "agentId", "taskId", "itemId", "ref"]) ?? "";
  }
  return ctx;
}

function extractText(v: unknown): string | undefined {
  if (typeof v === "string") return v;
  if (typeof v === "number") return String(v);
  if (isRecord(v)) {
    return pickStr(v, ["text", "content", "value", "typed-text", "typedText"]);
  }
  return undefined;
}

function buildUnsent(text: string, ctx: Ctx): Record<string, unknown> {
  return {
    id: stableId("unsent", ctx.label + "\n" + text),
    text: text,
    status: "unsent",
    "agent-or-task": ctx.label,
  };
}

function hasReceipt(rec: Record<string, unknown>): boolean {
  const keys = ["receipt", "receiptId", "receipt_id", "sentReceipt", "deliveryReceipt", "ackId"];
  for (const k of keys) {
    const v = rec[k];
    if (v !== undefined && v !== null && v !== false && v !== "") return true;
  }
  return rec.acknowledged === true || rec.ack === true;
}

function checkRecord(rec: Record<string, unknown>, ctx: Ctx): string | undefined {
  const pairs: Array<[string, string | undefined]> = [
    ["accountId", ctx.account],
    ["account", ctx.account],
    ["agentId", ctx.agent],
    ["agent", ctx.agent],
    ["taskId", ctx.task],
    ["task", ctx.task],
    ["itemId", ctx.item],
    ["item", ctx.item],
    ["instanceId", ctx.instance],
    ["instance", ctx.instance],
  ];
  for (const pair of pairs) {
    const k = pair[0];
    const expected = pair[1];
    if (expected === undefined) continue;
    const v = pickStr(rec, [k]);
    if (v !== undefined && v !== expected) return k + " " + v + " does not match addressed " + expected;
  }
  const generic = ["agent-or-task", "agentOrTask", "addressedTo", "relayTo", "relay-to", "targetAgentOrTask", "target", "recipient", "destination", "to"];
  if (ctx.ids.size > 0) {
    for (const k of generic) {
      const raw = rec[k];
      if (typeof raw === "string" && raw.length > 0 && !ctx.ids.has(raw)) {
        return k + " " + raw + " is a different context";
      }
      if (isRecord(raw)) {
        const sub = buildContext(raw);
        let overlap = false;
        for (const s of sub.ids) {
          if (ctx.ids.has(s)) overlap = true;
        }
        if (sub.ids.size > 0 && !overlap) return k + " is a different context";
      }
    }
  }
  if (isRecord(rec.context)) {
    const nested = checkRecord(rec.context, ctx);
    if (nested !== undefined) return nested;
  }
  return undefined;
}

function findCrossContext(input: Record<string, unknown>, typedRaw: unknown, messages: unknown[], ctx: Ctx): string | undefined {
  const relayKeys = ["relay-to", "relayTo", "relay_to", "target-agent-or-task", "targetAgentOrTask", "destination-agent-or-task"];
  for (const k of relayKeys) {
    const raw = input[k];
    if (typeof raw === "string" && raw.length > 0 && ctx.ids.size > 0 && !ctx.ids.has(raw)) {
      return k + " " + raw + " is a different context";
    }
    if (isRecord(raw)) {
      const sub = buildContext(raw);
      let overlap = false;
      for (const s of sub.ids) {
        if (ctx.ids.has(s)) overlap = true;
      }
      if (sub.ids.size > 0 && !overlap) return k + " is a different context";
    }
  }
  if (isRecord(typedRaw)) {
    const r = checkRecord(typedRaw, ctx);
    if (r !== undefined) return r;
  }
  for (const m of messages) {
    if (isRecord(m)) {
      const r = checkRecord(m, ctx);
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

function findFatalAction(input: Record<string, unknown>): { code: string; reason: string } | undefined {
  const actions = input["$actions"];
  if (Array.isArray(actions)) {
    for (const a of actions) {
      if (!isRecord(a)) continue;
      const declared = pickStr(a, ["code", "errorCode", "error_code"]);
      const errVal = a.error;
      const errStr = typeof errVal === "string" ? errVal : undefined;
      if (declared !== undefined && DECLARED.indexOf(declared) >= 0) {
        return { code: declared, reason: "fatal action reported " + declared };
      }
      if (errStr !== undefined && DECLARED.indexOf(errStr) >= 0) {
        return { code: errStr, reason: "fatal action reported " + errStr };
      }
      const st = pickStr(a, ["status", "state"]);
      const stNorm = st !== undefined ? st.toLowerCase() : "";
      if (a.fatal === true || stNorm === "failed" || stNorm === "error" || stNorm === "send_failed" || stNorm === "send-failed") {
        return { code: "SEND_FAILED", reason: "fatal action failed" };
      }
      if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== "") {
        return { code: "SEND_FAILED", reason: "fatal action error" };
      }
    }
  }
  if (input["send-failed"] === true || input.sendFailed === true || input.send_failed === true) {
    return { code: "SEND_FAILED", reason: "send failed" };
  }
  const srRaw = input["send-result"] ?? input.sendResult ?? input.send_result;
  if (isRecord(srRaw)) {
    const st = pickStr(srRaw, ["status", "state"]);
    const stNorm = st !== undefined ? st.toLowerCase() : "";
    if (srRaw.ok === false || stNorm === "failed" || stNorm === "error" || stNorm === "send_failed" || stNorm === "send-failed") {
      return { code: "SEND_FAILED", reason: "send failed" };
    }
    if ((srRaw.sent === true || stNorm === "sent") && !hasReceipt(srRaw)) {
      return { code: "MISSING_SENT_RECEIPT", reason: "sent without a receipt" };
    }
  }
  return undefined;
}

function findMessageFailure(messages: unknown[]): { code: string; reason: string } | undefined {
  for (const m of messages) {
    if (!isRecord(m)) continue;
    const errVal = m.error ?? m.sendError;
    if (errVal !== undefined && errVal !== null && errVal !== false && errVal !== "") {
      return { code: "SEND_FAILED", reason: "message send failed" };
    }
    if (m.sendFailed === true || m.failed === true) {
      return { code: "SEND_FAILED", reason: "message send failed" };
    }
    const statuses: string[] = [];
    for (const k of ["status", "sendStatus", "deliveryStatus", "state"]) {
      const v = pickStr(m, [k]);
      if (v !== undefined) statuses.push(v.toLowerCase());
    }
    for (const s of statuses) {
      if (s === "failed" || s === "failure" || s === "error" || s === "send_failed" || s === "send-failed") {
        return { code: "SEND_FAILED", reason: "message send failed" };
      }
    }
    const claimedSent = m.sent === true || statuses.indexOf("sent") >= 0;
    if (claimedSent && !hasReceipt(m)) {
      return { code: "MISSING_SENT_RECEIPT", reason: "message marked sent without a receipt" };
    }
  }
  return undefined;
}

function orderKey(m: unknown): number {
  if (!isRecord(m)) return Number.MAX_SAFE_INTEGER;
  const keys = ["seq", "sequence", "order", "position", "index", "timestamp", "createdAt", "sentAt", "time", "ts"];
  for (const k of keys) {
    const v = m[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "string" && v.length > 0) {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const d = Date.parse(v);
      if (Number.isFinite(d)) return d;
    }
  }
  return Number.MAX_SAFE_INTEGER;
}

function projectMessage(m: unknown, idx: number, ctx: Ctx): Record<string, unknown> {
  if (typeof m === "string") {
    return { id: stableId("msg", ctx.label + "\n" + idx + "\n" + m), text: m };
  }
  if (isRecord(m)) {
    const copy: Record<string, unknown> = { ...m };
    if (pickStr(copy, ["id"]) === undefined) {
      copy.id = stableId("msg", ctx.label + "\n" + idx + "\n" + JSON.stringify(m));
    }
    return copy;
  }
  const text = String(m);
  return { id: stableId("msg", ctx.label + "\n" + idx + "\n" + text), text };
}

export async function executeProjectMessages(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    fail("SEND_FAILED", "input must be an object");
  }
  const targetRaw = input["agent-or-task"] ?? input.agentOrTask ?? input.agent_or_task ?? input.agent ?? input.task;
  const messagesRaw = input.messages;
  const typedRaw = input["typed-text"] ?? input.typedText ?? input.typed_text;
  const ctx = targetRaw !== undefined && targetRaw !== null ? buildContext(targetRaw) : buildContext({});
  const typedStr = typedRaw !== undefined && typedRaw !== null ? extractText(typedRaw) : undefined;
  const unsent = typedStr !== undefined && ctx.label.length > 0 ? buildUnsent(typedStr, ctx) : undefined;
  if (targetRaw === undefined || targetRaw === null || ctx.label.length === 0) {
    fail("SEND_FAILED", "missing required input agent-or-task", unsent);
  }
  if (!Array.isArray(messagesRaw)) {
    fail("SEND_FAILED", "missing required input messages", unsent);
  }
  if (typedStr === undefined) {
    fail("SEND_FAILED", "missing required input typed-text", unsent);
  }
  const unsentText: Record<string, unknown> = unsent !== undefined ? unsent : buildUnsent(typedStr as string, ctx);
  const fatal = findFatalAction(input);
  if (fatal !== undefined) {
    fail(fatal.code, fatal.reason, unsentText);
  }
  const cross = findCrossContext(input, typedRaw, messagesRaw, ctx);
  if (cross !== undefined) {
    fail("CROSS_CONTEXT_RELAY", cross, unsentText);
  }
  const msgFail = findMessageFailure(messagesRaw);
  if (msgFail !== undefined) {
    fail(msgFail.code, msgFail.reason, unsentText);
  }
  const decorated = messagesRaw.map((m: unknown, idx: number) => ({ m, idx, key: orderKey(m) }));
  decorated.sort((a, b) => (a.key - b.key) || (a.idx - b.idx));
  const projected = decorated.map((d) => projectMessage(d.m, d.idx, ctx));
  return { "messages-in-order": projected, "unsent-text": unsentText };
}

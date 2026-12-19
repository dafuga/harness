export async function executeConfirmDelivery(input: Record<string, unknown>): Promise<Record<string, unknown>> {
type Err = Error & { code: string; [key: string]: unknown };
function fail(code: string, message: string, text?: string, reply?: Record<string, unknown>): never {
const err = new Error(message) as Err;
err.code = code;
if (text !== undefined) { err.text = text; err.unsentText = text; }
if (reply !== undefined) { err.reply = reply; err.deliveryStatus = "not-sent"; err["delivery-status"] = "not-sent"; }
throw err;
}
function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === "object" && v !== null && !Array.isArray(v); }
function asRecord(v: unknown): Record<string, unknown> | null {
if (isRecord(v)) return v;
if (typeof v === "string") {
const t = v.trim();
if (t.startsWith("{")) {
try { const parsed: unknown = JSON.parse(t); if (isRecord(parsed)) return parsed; } catch { return null; }
}
}
return null;
}
function pick(rec: Record<string, unknown>, keys: string[]): unknown {
for (const k of keys) { if (rec[k] !== undefined) return rec[k]; }
return undefined;
}
function idString(v: unknown): string | null {
if (v === null || v === undefined || typeof v === "boolean") return null;
if (typeof v === "string") { const t = v.trim(); return t === "" ? null : t; }
if (typeof v === "number") return String(v);
if (isRecord(v)) {
const keys = ["id","actorId","actor_id","userId","user_id","agentId","agent_id","taskId","task_id","targetId","target_id","messageId","message_id","instanceId","instance_id","senderId","recipientId"];
for (const k of keys) { const s = idString(v[k]); if (s !== null) return s; }
const nested = asRecord(v["instance"]) ?? asRecord(v["agent"]) ?? asRecord(v["task"]) ?? asRecord(v["actor"]);
if (nested !== null) return idString(nested);
}
return null;
}
function entityId(v: unknown, keys: string[]): string | null {
if (typeof v === "string" || typeof v === "number") return idString(v);
const rec = asRecord(v);
if (rec === null) return null;
const direct = idString(pick(rec, keys));
if (direct !== null) return direct;
return idString(rec["id"]);
}
function norm(v: unknown): string | null {
if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
const s = String(v).trim().toLowerCase().replaceAll("_", "-").replaceAll(" ", "-");
return s === "" ? null : s;
}
const rec = asRecord(v);
if (rec !== null) return norm(pick(rec, ["status","state","value","type","outcome","result"]));
return null;
}
function flagTrue(rec: Record<string, unknown>, keys: string[]): boolean {
for (const k of keys) {
const v = rec[k];
if (v === true) return true;
if (typeof v === "string" && (v.trim().toLowerCase() === "true" || v.trim().toLowerCase() === "yes")) return true;
}
return false;
}
function flagFalse(rec: Record<string, unknown>, keys: string[]): boolean {
for (const k of keys) {
const v = rec[k];
if (v === false) return true;
if (typeof v === "string" && (v.trim().toLowerCase() === "false" || v.trim().toLowerCase() === "no")) return true;
}
return false;
}
const src: Record<string, unknown> = isRecord(input) ? input : {};
const intentRaw = pick(src, ["save-intent","saveIntent","save_intent","saveMessageIntent"]);
if (intentRaw === undefined) fail("MISSING_STABLE_ID", "save-intent is missing");
const intent = asRecord(intentRaw);
if (intent === null) fail("MISSING_STABLE_ID", "save-intent is missing");
const intentMessage = asRecord(intent["message"]) ?? {};
const textValue = pick(intentMessage, ["text","body","content"]) ?? pick(intent, ["text","body","content"]) ?? pick(src, ["text"]);
const originalText = typeof textValue === "string" ? textValue : textValue === null || textValue === undefined ? "" : String(textValue);
const actorRaw = pick(src, ["actor","actorId","actor_id","sender"]);
if (actorRaw === undefined) fail("UNAUTHENTICATED", "actor is missing", originalText);
const actorRec = asRecord(actorRaw);
if (actorRec !== null && flagFalse(actorRec, ["authenticated","verified"])) fail("UNAUTHENTICATED", "actor is not authenticated", originalText);
const intentActorId = idString(pick(intent, ["actorId","actor_id","senderId","userId","user_id"])) ?? (intent["actor"] !== undefined ? entityId(intent["actor"], ["actorId","userId"]) : null);
let actorId = entityId(actorRaw, ["actorId","actor_id","userId","user_id","subjectId","senderId"]);
if (actorId === null && actorRaw === true) actorId = intentActorId;
if (actorId === null) fail("UNAUTHENTICATED", "actor identity is missing", originalText);
if (intentActorId !== null && actorId !== intentActorId) fail("SCOPE_MISMATCH", "actor does not match save intent", originalText);
const messageIdRaw = pick(src, ["messageId","message_id","message-id"]);
if (messageIdRaw === undefined) fail("MISSING_STABLE_ID", "messageId is missing", originalText);
const inputMessageId = entityId(messageIdRaw, ["messageId","message_id"]);
const intentMessageId = idString(pick(intent, ["messageId","message_id"])) ?? idString(pick(intentMessage, ["id","messageId","message_id"]));
const messageId = inputMessageId ?? intentMessageId;
if (messageId === null) fail("MISSING_STABLE_ID", "messageId is missing", originalText);
if (inputMessageId !== null && intentMessageId !== null && inputMessageId !== intentMessageId) fail("SCOPE_MISMATCH", "messageId does not match save intent", originalText, { ...intentMessage, id: messageId, text: originalText, status: "not-sent", sent: false });
const agentRaw = pick(src, ["agent","agentId","agent_id"]);
if (agentRaw === undefined) fail("MISSING_STABLE_ID", "agent is missing", originalText);
const agentRec = asRecord(agentRaw);
const inputAgentId = entityId(agentRaw, ["agentId","agent_id"]);
const taskRaw = pick(src, ["task","taskId","task_id"]);
if (taskRaw === undefined) fail("MISSING_STABLE_ID", "task is missing", originalText);
const taskRec = asRecord(taskRaw);
const inputTaskId = entityId(taskRaw, ["taskId","task_id"]);
const targetType = norm(pick(intent, ["targetType","target_type","recipientType","recipient_type"]));
const intentTargetId = idString(pick(intent, ["targetId","target_id","recipientId","recipient_id"]));
const intentAgentId = idString(pick(intent, ["agentId","agent_id"])) ?? idString(pick(intentMessage, ["agentId","agent_id"])) ?? (targetType === "agent" ? intentTargetId : null) ?? (intent["agent"] !== undefined ? entityId(intent["agent"], ["agentId","agent_id"]) : null);
if (inputAgentId !== null && intentAgentId !== null && inputAgentId !== intentAgentId) fail("SCOPE_MISMATCH", "agent does not match save intent", originalText);
const agentId = inputAgentId ?? intentAgentId;
if (targetType === "agent" && agentId === null) fail("MISSING_STABLE_ID", "agent identity is missing", originalText);
if (targetType === "agent" && intentTargetId !== null && agentId !== null && intentTargetId !== agentId) fail("SCOPE_MISMATCH", "agent does not match target", originalText);
const intentTaskId = idString(pick(intent, ["taskId","task_id"]));
if (inputTaskId !== null && intentTaskId !== null && inputTaskId !== intentTaskId) fail("SCOPE_MISMATCH", "task does not match save intent", originalText);
const taskId = inputTaskId ?? intentTaskId;
if (targetType === "task" && taskId === null) fail("MISSING_STABLE_ID", "task identity is missing", originalText);
if (targetType === "task" && intentTargetId !== null && taskId !== null && intentTargetId !== taskId) fail("SCOPE_MISMATCH", "task does not match target", originalText);
const baseReply: Record<string, unknown> = { ...intentMessage, id: messageId, text: originalText };
if (agentId !== null) baseReply["agentId"] = agentId;
if (taskId !== null && "taskId" in intentMessage) baseReply["taskId"] = taskId;
const notSentReply: Record<string, unknown> = { ...baseReply, status: "not-sent", sent: false };
const receiptRaw = pick(src, ["dispatchReceipt","dispatch-receipt","dispatch_receipt","receipt","dispatch"]);
if (receiptRaw === undefined || receiptRaw === null) fail("NOT_SENT", "dispatch receipt is missing", originalText, notSentReply);
const receiptTop = asRecord(receiptRaw);
if (receiptTop === null) fail("NOT_SENT", "dispatch receipt is missing", originalText, notSentReply);
const nestedReceipt = asRecord(receiptTop["receipt"]) ?? asRecord(receiptTop["dispatch"]) ?? asRecord(receiptTop["deliveryReceipt"]);
const receipt: Record<string, unknown> = nestedReceipt !== null ? { ...receiptTop, ...nestedReceipt } : receiptTop;
const rMessageId = idString(pick(receipt, ["messageId","message_id","msgId","msg_id"]));
const rActorId = idString(pick(receipt, ["actorId","actor_id","senderId","sender_id","fromId","userId","user_id"])) ?? entityId(receipt["actor"], ["actorId","userId"]) ?? entityId(receipt["sender"], ["actorId","userId"]);
const rTargetId = idString(pick(receipt, ["targetId","target_id","recipientId","recipient_id","toId"]));
const rAgentId = idString(pick(receipt, ["agentId","agent_id"])) ?? entityId(receipt["agent"], ["agentId","agent_id"]);
const rTaskId = idString(pick(receipt, ["taskId","task_id"])) ?? entityId(receipt["task"], ["taskId","task_id"]);
const rTargetType = norm(pick(receipt, ["targetType","target_type","recipientType","recipient_type"]));
const rInstanceId = idString(pick(receipt, ["instanceId","instance_id","instance"]));
const intentInstanceId = idString(pick(intent, ["instanceId","instance_id","instance"]));
const agentInstanceId = agentRec !== null ? idString(pick(agentRec, ["instanceId","instance_id","instance"])) : null;
const taskInstanceId = taskRec !== null ? idString(pick(taskRec, ["instanceId","instance_id","instance"])) : null;
const rAgentInstanceId = idString(pick(receipt, ["agentInstanceId","agentInstance_id"]));
function mismatch(a: string | null, b: string | null): boolean { return a !== null && b !== null && a !== b; }
if (mismatch(rMessageId, messageId)) fail("SCOPE_MISMATCH", "receipt messageId does not match", originalText, notSentReply);
if (mismatch(rActorId, actorId)) fail("SCOPE_MISMATCH", "receipt actor does not match", originalText, notSentReply);
if (mismatch(rActorId, intentActorId)) fail("SCOPE_MISMATCH", "receipt actor does not match save intent", originalText, notSentReply);
if (mismatch(rTargetId, intentTargetId)) fail("SCOPE_MISMATCH", "receipt target does not match save intent", originalText, notSentReply);
if (targetType === "agent" && mismatch(rTargetId, agentId)) fail("SCOPE_MISMATCH", "receipt target does not match agent", originalText, notSentReply);
if (targetType === "task" && mismatch(rTargetId, taskId)) fail("SCOPE_MISMATCH", "receipt target does not match task", originalText, notSentReply);
if (mismatch(rAgentId, agentId)) fail("SCOPE_MISMATCH", "receipt agent does not match", originalText, notSentReply);
if (mismatch(rTaskId, taskId)) fail("SCOPE_MISMATCH", "receipt task does not match", originalText, notSentReply);
if (mismatch(rTaskId, intentTaskId)) fail("SCOPE_MISMATCH", "receipt task does not match save intent", originalText, notSentReply);
if (mismatch(rTargetType, targetType)) fail("SCOPE_MISMATCH", "receipt target type does not match", originalText, notSentReply);
if (mismatch(rInstanceId, intentInstanceId)) fail("SCOPE_MISMATCH", "receipt instance does not match save intent", originalText, notSentReply);
if (mismatch(rInstanceId, agentInstanceId)) fail("SCOPE_MISMATCH", "receipt instance does not match agent", originalText, notSentReply);
if (mismatch(rInstanceId, taskInstanceId)) fail("SCOPE_MISMATCH", "receipt instance does not match task", originalText, notSentReply);
if (mismatch(rAgentInstanceId, agentInstanceId)) fail("SCOPE_MISMATCH", "receipt agent instance does not match agent", originalText, notSentReply);
const statusRaw = pick(receipt, ["deliveryStatus","delivery_status","status","state","outcome","result","confirmStatus","confirmationStatus","confirmation","deliveryState"]);
let status = norm(statusRaw);
if (status === null) status = norm(receipt["delivery"]);
const failedStatuses = new Set(["failed","failure","error","errored","rejected","not-sent","unsent","undelivered","not-delivered","delivery-failed","send-failed","dispatch-failed","dropped","cancelled","canceled","aborted","timeout","timed-out","unavailable"]);
const sentStatuses = new Set(["sent","delivered","confirmed","confirmed-delivery","delivery-confirmed","complete","completed","done","success","succeeded","successful","replied","reply-sent"]);
const untrusted = flagFalse(receipt, ["trusted","verified","isTrusted","isVerified"]);
const receiptError = pick(receipt, ["error","failureReason"]);
const hasReceiptError = typeof receiptError === "string" ? receiptError.trim() !== "" : receiptError !== null && receiptError !== undefined && receiptError !== false;
const confirmedFlag = flagTrue(receipt, ["confirmed","deliveryConfirmed","isConfirmed","delivered","isDelivered"]);
const sentFlag = flagTrue(receipt, ["sent","isSent"]);
const acceptedFlag = flagTrue(receipt, ["accepted","isAccepted","dispatched","isDispatched"]);
const okFlag = flagTrue(receipt, ["ok","success","succeeded"]);
const negativeFlag = flagFalse(receipt, ["sent","isSent","delivered","isDelivered","confirmed","deliveryConfirmed"]) && !acceptedFlag && !okFlag;
let decision: "sent" | "accepted" | "not-sent";
if (untrusted) decision = "not-sent";
else if (status !== null && failedStatuses.has(status)) decision = "not-sent";
else if (status !== null) decision = sentStatuses.has(status) ? "sent" : "accepted";
else if (confirmedFlag || sentFlag) decision = "sent";
else if (hasReceiptError || negativeFlag) decision = "not-sent";
else decision = "accepted";
if (decision === "not-sent") fail("NOT_SENT", "dispatch was not confirmed as sent", originalText, notSentReply);
if (decision === "sent") return { reply: { ...baseReply, status: "sent", sent: true }, "delivery-status": "sent" };
return { reply: { ...baseReply, status: "accepted", sent: false }, "delivery-status": "accepted" };
}

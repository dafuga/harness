export async function executeReadMessages(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  type AnyRecord = Record<string, unknown>;
  function isRecord(value: unknown): value is AnyRecord {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function text(value: unknown): string | undefined {
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed.length > 0 ? trimmed : undefined;
    }
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
    return undefined;
  }
  function pick(record: AnyRecord, keys: string[]): string | undefined {
    for (const key of keys) {
      const found = text(record[key]);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  function fail(code: string, message: string): never {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  }
  function accountOf(record: AnyRecord): string | undefined {
    return pick(record, ["account", "accountId", "account_id", "ownerAccount", "ownerAccountId"]);
  }
  function instanceOf(record: AnyRecord): string | undefined {
    return pick(record, ["instance", "instanceId", "instance_id", "instanceID"]);
  }
  function targetOf(record: AnyRecord): string | undefined {
    return pick(record, ["target", "targetId", "target_id", "targetID", "recipient", "recipientId", "recipient_id", "recipientID", "toId", "toID", "to", "userId", "customerId", "contactId", "peerId", "peer"]);
  }
  if (!isRecord(input)) fail("UNAUTHENTICATED", "actor is required for an authenticated read");
  if (input.authenticated === false) fail("UNAUTHENTICATED", "actor is not authenticated");
  const rawActor = input.actor;
  if (rawActor === undefined || rawActor === null || rawActor === "") fail("UNAUTHENTICATED", "actor is required for an authenticated read");
  const actorRecord: AnyRecord = isRecord(rawActor) ? rawActor : {};
  const actorIdentity = typeof rawActor === "string" ? text(rawActor) : pick(actorRecord, ["account", "accountId", "account_id", "id", "userId", "user_id", "actorId", "actor_id"]);
  for (const flag of ["authenticated", "isAuthenticated", "is_authenticated", "authorized", "isAuthorized"]) {
    if (actorRecord[flag] === false) fail("UNAUTHENTICATED", "actor is not authenticated");
  }
  if (actorIdentity === undefined) fail("UNAUTHENTICATED", "actor identity is required for an authenticated read");
  const rawAgent = input.agent;
  if (rawAgent === undefined || rawAgent === null || rawAgent === "") fail("SCOPE_MISMATCH", "agent scope is required");
  const agentRecord: AnyRecord = isRecord(rawAgent) ? rawAgent : {};
  const rawTask = input.task;
  if (rawTask === undefined || rawTask === null || rawTask === "") fail("SCOPE_MISMATCH", "task scope is required");
  const taskRecord: AnyRecord = isRecord(rawTask) ? rawTask : {};
  const actorAccount = accountOf(actorRecord) || (typeof rawActor === "string" ? actorIdentity : undefined);
  const actorInstance = instanceOf(actorRecord);
  const agentAccount = accountOf(agentRecord);
  const agentInstance = instanceOf(agentRecord);
  const taskAccount = accountOf(taskRecord);
  const taskInstance = instanceOf(taskRecord);
  const inputAccount = accountOf(input);
  const inputInstance = instanceOf(input);
  const accounts = [actorAccount, agentAccount, taskAccount, inputAccount].filter((value): value is string => value !== undefined);
  for (const value of accounts) {
    if (value !== accounts[0]) fail("SCOPE_MISMATCH", "account scope does not match the authorized actor");
  }
  const instances = [actorInstance, taskInstance, agentInstance, inputInstance].filter((value): value is string => value !== undefined);
  for (const value of instances) {
    if (value !== instances[0]) fail("SCOPE_MISMATCH", "instance scope does not match the authorized actor");
  }
  const expectedAccount = accounts[0];
  const expectedInstance = instances[0];
  const expectedTarget = targetOf(taskRecord) || targetOf(input) || targetOf(agentRecord);
  const rawHistory = input.history;
  if (rawHistory === undefined || rawHistory === null) fail("SCOPE_MISMATCH", "history is required");
  let entries: unknown[] = [];
  if (Array.isArray(rawHistory)) {
    entries = rawHistory;
  } else if (isRecord(rawHistory)) {
    let found: unknown[] | undefined;
    for (const key of ["messages", "items", "entries", "receipts", "history", "records"]) {
      const candidate = rawHistory[key];
      if (Array.isArray(candidate)) { found = candidate; break; }
    }
    if (found !== undefined) entries = found;
    else if (pick(rawHistory, ["stableId", "stable_id", "id", "messageId", "message_id"]) !== undefined || pick(rawHistory, ["body", "text", "content"]) !== undefined) entries = [rawHistory];
    else fail("SCOPE_MISMATCH", "history is required");
  } else {
    fail("SCOPE_MISMATCH", "history is required");
  }
  const unsent = ["draft", "pending", "queued", "sending", "failed", "unsent", "not_sent", "not-sent", "not sent"];
  const messages: AnyRecord[] = [];
  let sawMismatch = false;
  for (const entry of entries) {
    if (!isRecord(entry)) fail("MISSING_STABLE_ID", "history entry is missing a stable id");
    const entryAccount = accountOf(entry);
    const entryInstance = instanceOf(entry);
    const entryTarget = targetOf(entry);
    const mismatched = (expectedAccount !== undefined && entryAccount !== undefined && entryAccount !== expectedAccount) || (expectedInstance !== undefined && entryInstance !== undefined && entryInstance !== expectedInstance) || (expectedTarget !== undefined && entryTarget !== undefined && entryTarget !== expectedTarget);
    if (mismatched) { sawMismatch = true; continue; }
    const stableId = pick(entry, ["stableId", "stable_id", "id", "messageId", "message_id", "receiptId", "receipt_id", "readReceiptId", "read_receipt_id"]);
    if (stableId === undefined) fail("MISSING_STABLE_ID", "history entry is missing a stable id");
    if (entry.sent === false) fail("NOT_SENT", "history entry was not sent");
    const status = pick(entry, ["status", "state", "deliveryStatus", "delivery_status"]);
    const receiptStatus = pick(entry, ["receiptStatus", "receipt_status"]);
    for (const candidate of [status, receiptStatus]) {
      if (candidate !== undefined && unsent.indexOf(candidate.toLowerCase()) >= 0) fail("NOT_SENT", "history entry was not sent");
    }
    const body = pick(entry, ["body", "text", "content", "messageText", "message_text", "message"]);
    const sender = pick(entry, ["sender", "senderId", "sender_id", "author", "authorId", "from", "fromId", "agentId", "agent_id"]);
    const sentAt = pick(entry, ["sentAt", "sent_at", "createdAt", "created_at", "timestamp", "time"]);
    const readAt = pick(entry, ["readAt", "read_at", "receiptAt", "receipt_at"]);
    const receiptId = pick(entry, ["readReceiptId", "read_receipt_id", "receiptId", "receipt_id"]);
    const projected: AnyRecord = { id: stableId, stableId: stableId, messageId: stableId };
    const accountValue = entryAccount || expectedAccount;
    if (accountValue !== undefined) projected.account = accountValue;
    const instanceValue = entryInstance || expectedInstance;
    if (instanceValue !== undefined) projected.instance = instanceValue;
    const targetValue = entryTarget || expectedTarget;
    if (targetValue !== undefined) { projected.target = targetValue; projected.targetId = targetValue; }
    if (sender !== undefined) projected.sender = sender;
    if (body !== undefined) { projected.body = body; projected.text = body; }
    projected.status = status || "sent";
    if (sentAt !== undefined) projected.sentAt = sentAt;
    if (readAt !== undefined) projected.readAt = readAt;
    if (receiptId !== undefined && receiptId !== stableId) projected.readReceiptId = receiptId;
    const conversationId = pick(entry, ["conversationId", "conversation_id", "threadId", "thread_id"]);
    if (conversationId !== undefined) projected.conversationId = conversationId;
    messages.push(projected);
  }
  if (entries.length > 0 && messages.length === 0 && sawMismatch) fail("SCOPE_MISMATCH", "history does not match the authorized account, instance, and target");
  return { messages: messages };
}

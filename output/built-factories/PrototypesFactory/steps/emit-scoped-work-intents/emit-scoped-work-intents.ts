function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function textOf(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}
function failWith(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function directIds(source: Record<string, unknown>, keys: string[], depth: number): string[] {
  const out: string[] = [];
  for (const key of keys) {
    const text = textOf(source[key]);
    if (text) out.push(text);
  }
  if (depth >= 4) return out;
  const nestedKeys = ["part", "target", "component", "selectedPart", "pickedPart"];
  for (const key of nestedKeys) {
    const nested = source[key];
    if (isRecord(nested)) {
      const innerKeys = keys.includes("id") ? keys : [...keys, "id"];
      for (const inner of directIds(nested, innerKeys, depth + 1)) out.push(inner);
    } else {
      const text = textOf(nested);
      if (text) out.push(text);
    }
  }
  return out;
}
const PART_ID_KEYS = ["partId", "id", "componentId", "targetPartId", "pickedPartId", "selectedPartId", "part_id", "component_id", "targetId", "elementId", "slug", "key"];
const PART_WEAK_KEYS = ["partName", "name", "title", "label"];
const THREAD_PART_KEYS = ["partId", "targetPartId", "pickedPartId", "selectedPartId", "componentId", "part_id", "component_id", "targetId", "elementId"];
function partIdentifiers(part: Record<string, unknown>): Set<string> {
  return new Set<string>([...directIds(part, PART_ID_KEYS, 0), ...directIds(part, PART_WEAK_KEYS, 0)]);
}
function threadPartIdentifiers(thread: Record<string, unknown>): string[] {
  const strong = directIds(thread, THREAD_PART_KEYS, 0);
  if (strong.length > 0) return strong;
  return directIds(thread, PART_WEAK_KEYS, 0);
}
function partCommentIdentifiers(part: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  for (const key of ["commentIds", "threadIds", "comments", "threads"]) {
    const raw = part[key];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (isRecord(item)) {
          const text = textOf(item.id) || textOf(item.commentId) || textOf(item.threadId);
          if (text) out.add(text);
        } else {
          const text = textOf(item);
          if (text) out.add(text);
        }
      }
    } else {
      const text = textOf(raw);
      if (text) out.add(text);
    }
  }
  const single = textOf(part.commentId) || textOf(part.threadId);
  if (single) out.add(single);
  return out;
}
function threadCommentIdentifiers(thread: Record<string, unknown>): Set<string> {
  const out = new Set<string>();
  for (const key of ["id", "commentId", "threadId"]) {
    const text = textOf(thread[key]);
    if (text) out.add(text);
  }
  return out;
}
function normalizeList(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const item of raw) {
    if (isRecord(item)) out.push(item);
    else if (typeof item === "string" || typeof item === "number") out.push({ id: textOf(item), text: textOf(item) });
    else out.push({});
  }
  return out;
}
function collectScopeIdentifiers(scope: unknown): { ids: Set<string>; wildcard: boolean } {
  const ids = new Set<string>();
  let wildcard = false;
  const visit = (current: unknown, depth: number): void => {
    if (depth > 6) return;
    if (typeof current === "string" || typeof current === "number") {
      const text = textOf(current);
      if (!text) return;
      for (const piece of text.split(",")) {
        const trimmed = piece.trim();
        if (!trimmed) continue;
        if (trimmed === "*") wildcard = true;
        else ids.add(trimmed);
      }
      return;
    }
    if (Array.isArray(current)) {
      for (const item of current) visit(item, depth + 1);
      return;
    }
    if (!isRecord(current)) return;
    if (current.all === true || current.wildcard === true || current.anyPart === true) wildcard = true;
    const keys = ["partIds", "componentIds", "ids", "parts", "partsToChange", "components", "elements", "targets", "target", "authorizedPartIds", "allowedPartIds", "allowedIds", "selectedPartIds", "targetPartIds", "commentIds", "threadIds", "partId", "componentId", "targetPartId", "pickedPartId", "selectedPartId", "part_id", "component_id", "slug", "name", "title", "partName", "label", "key", "id", "part", "scope", "authorizedScope", "allowedScope", "selection", "selected", "comments", "threads"];
    for (const key of keys) {
      if (key in current) visit(current[key], depth + 1);
    }
    for (const entry of Object.entries(current)) {
      if (entry[1] === true && entry[0] !== "all" && entry[0] !== "wildcard" && entry[0] !== "anyPart") ids.add(entry[0]);
    }
  };
  visit(scope, 0);
  return { ids: ids, wildcard: wildcard };
}
function collectReceipts(current: unknown, out: unknown[], depth: number): void {
  if (depth > 7) return;
  if (Array.isArray(current)) {
    for (const item of current) collectReceipts(item, out, depth + 1);
    return;
  }
  if (!isRecord(current)) return;
  const keys = ["hostReceipt", "receipt", "hostReceipts", "receipts", "hostReceiptId", "receiptId", "host_receipt"];
  for (const key of keys) {
    if (key in current) {
      const found = current[key];
      if (found !== null && found !== undefined && found !== false && found !== "") out.push(found);
    }
  }
  for (const nested of Object.values(current)) collectReceipts(nested, out, depth + 1);
}
function receiptMatches(receipt: unknown, correlationId: string): boolean {
  if (receipt === null || receipt === undefined || receipt === false) return false;
  if (typeof receipt === "string") return receipt.trim().length > 0;
  if (typeof receipt === "number") return true;
  if (Array.isArray(receipt)) return receipt.some((item) => receiptMatches(item, correlationId));
  if (!isRecord(receipt)) return false;
  const corrKeys = ["correlationId", "correlation_id", "correlationID"];
  const hasCorrKey = corrKeys.some((key) => key in receipt);
  if (hasCorrKey) {
    if (!correlationId) return false;
    return corrKeys.some((key) => textOf(receipt[key]) === correlationId);
  }
  const markerKeys = ["id", "receiptId", "hostReceiptId", "status", "state", "type", "kind", "receivedAt", "issuedAt", "timestamp"];
  if (markerKeys.some((key) => textOf(receipt[key]) !== "" || receipt[key] === true)) return true;
  return Object.keys(receipt).length > 0;
}
export async function executeEmitScopedWorkIntents(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const source: Record<string, unknown> = isRecord(input) ? input : {};
  const parts = normalizeList(source.partsToChange);
  const threads = normalizeList(source.commentThreads !== undefined ? source.commentThreads : source.threads !== undefined ? source.threads : source.comments);
  const scopeSource = source.authorizedScope !== undefined ? source.authorizedScope : source.allowedScope !== undefined ? source.allowedScope : source.scope;
  const scope = collectScopeIdentifiers(scopeSource);
  if (!scope.wildcard && scope.ids.size === 0) {
    failWith("SCOPE_DENIED", "authorizedScope is missing or empty, so no part is authorized.");
  }
  for (const part of parts) {
    if (scope.wildcard) break;
    const candidates = new Set<string>([...partIdentifiers(part), ...partCommentIdentifiers(part)]);
    let covered = false;
    for (const candidate of candidates) {
      if (scope.ids.has(candidate)) {
        covered = true;
        break;
      }
    }
    if (!covered) {
      const label = textOf(part.partId) || textOf(part.id) || textOf(part.componentId) || "unknown-part";
      failWith("SCOPE_DENIED", "authorizedScope does not cover part " + label + ".");
    }
  }
  const findPartForThread = (thread: Record<string, unknown>): Record<string, unknown> | undefined => {
    const wanted = threadPartIdentifiers(thread);
    const commentIds = threadCommentIdentifiers(thread);
    for (const part of parts) {
      const partIds = partIdentifiers(part);
      for (const id of wanted) {
        if (partIds.has(id)) return part;
      }
      const knownComments = partCommentIdentifiers(part);
      for (const id of commentIds) {
        if (knownComments.has(id)) return part;
      }
    }
    return undefined;
  };
  for (const thread of threads) {
    if (!findPartForThread(thread)) {
      const label = textOf(thread.commentId) || textOf(thread.id) || "unknown-comment";
      failWith("UNRESOLVED_COMMENT", "Comment thread " + label + " cannot be resolved to a part in partsToChange.");
    }
  }
  const correlationId = textOf(source.correlationId !== undefined ? source.correlationId : source.correlation_id);
  const receipts: unknown[] = [];
  collectReceipts(source, receipts, 0);
  let receiptOk = false;
  if (receipts.length > 0) {
    receiptOk = receipts.some((receipt) => receiptMatches(receipt, correlationId));
  } else if (correlationId) {
    const carried = new Set<string>();
    for (const record of [...parts, ...threads]) {
      const carriedId = textOf(record.correlationId) || textOf(record.correlation_id);
      if (carriedId) carried.add(carriedId);
    }
    receiptOk = carried.size === 0 || carried.has(correlationId);
  }
  if (!receiptOk) {
    failWith("MISSING_HOST_RECEIPT", "No host receipt is present for correlationId " + (correlationId || "(missing)") + ".");
  }
  const selection = collectScopeIdentifiers(source.selection);
  let chosenThreads = threads;
  if (!selection.wildcard && selection.ids.size > 0 && threads.length > 0) {
    const filtered = threads.filter((thread) => {
      const part = findPartForThread(thread);
      const candidates = new Set<string>([...threadPartIdentifiers(thread), ...threadCommentIdentifiers(thread), ...(part ? [...partIdentifiers(part), ...partCommentIdentifiers(part)] : [])]);
      for (const candidate of candidates) {
        if (selection.ids.has(candidate)) return true;
      }
      return false;
    });
    if (filtered.length > 0) chosenThreads = filtered;
  }
  const scopedPartIds: string[] = [];
  const scopedComponentIds: string[] = [];
  for (const part of parts) {
    const pid = textOf(part.partId) || textOf(part.id);
    if (pid && !scopedPartIds.includes(pid)) scopedPartIds.push(pid);
    const cid = textOf(part.componentId);
    if (cid && !scopedComponentIds.includes(cid)) scopedComponentIds.push(cid);
  }
  const typedIntents = chosenThreads.map((thread) => {
    const part = findPartForThread(thread) || {};
    const partId = textOf(part.partId) || textOf(part.id) || textOf(thread.partId) || textOf(thread.targetPartId) || "";
    const componentId = textOf(part.componentId) || textOf(thread.componentId) || partId;
    const commentId = textOf(thread.commentId) || textOf(thread.id);
    const threadId = textOf(thread.threadId) || textOf(thread.id) || commentId;
    const text = textOf(thread.text) || textOf(thread.body) || textOf(thread.content) || textOf(thread.message);
    const intent: Record<string, unknown> = {
      type: "comment-work-intent",
      intentType: "comment-work-intent",
      action: "turn-comment-into-work",
      factory: "AgentsServerFactory",
      targetFactory: "AgentsServerFactory",
      commentId: commentId,
      threadId: threadId,
      partId: partId,
      targetPartId: partId,
      componentId: componentId,
      text: text,
      body: text,
      scope: { partIds: [...scopedPartIds], componentIds: [...scopedComponentIds] },
      source: "commentThreads",
    };
    const intentCorrelationId = correlationId || textOf(thread.correlationId) || textOf(part.correlationId);
    if (intentCorrelationId) intent.correlationId = intentCorrelationId;
    const designVersionId = textOf(thread.designVersionId) || textOf(part.designVersionId);
    if (designVersionId) intent.designVersionId = designVersionId;
    const authorId = textOf(thread.authorId);
    if (authorId) intent.authorId = authorId;
    const status = textOf(thread.status);
    if (status) intent.status = status;
    return intent;
  });
  return { typedIntents: typedIntents };
}

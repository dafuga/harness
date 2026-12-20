type CommentEntry = { comment: Record<string, any>; index: number; revision: number | undefined; time: number | undefined };
type CommentGroup = { partId: string | undefined; entries: CommentEntry[] };
export async function executeGroupCommentsByPart(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const fail = (code: string, message: string): never => {
    const error = new Error(message) as Error & { code: string };
    error.code = code;
    throw error;
  };
  const isRecord = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);
  const scalarText = (value: unknown): string | undefined => {
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed === '' ? undefined : trimmed;
    }
    if (typeof value === 'number' && Number.isFinite(value)) return String(value);
    return undefined;
  };
  const firstScalar = (record: Record<string, any>, keys: string[]): string | undefined => {
    for (const key of keys) {
      const found = scalarText(record[key]);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const numericValue = (value: unknown): number | undefined => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '') {
      const parsed = Number(value.trim());
      return Number.isFinite(parsed) ? parsed : undefined;
    }
    return undefined;
  };
  const firstNumeric = (record: Record<string, any>, keys: string[]): number | undefined => {
    for (const key of keys) {
      const found = numericValue(record[key]);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  const rawText = (record: Record<string, any>): string | undefined => {
    const keys = ['text', 'content', 'body', 'message'];
    for (const key of keys) {
      const value = record[key];
      if (typeof value === 'string' && value.trim() !== '') return value;
    }
    return undefined;
  };
  const stringList = (value: unknown): string[] | undefined => {
    if (Array.isArray(value)) {
      const list: string[] = [];
      for (const item of value) {
        const text = scalarText(item);
        if (text !== undefined) list.push(text);
      }
      return list;
    }
    const single = scalarText(value);
    return single === undefined ? undefined : [single];
  };
  const partIdOf = (value: unknown): string | undefined => {
    const directScalar = scalarText(value);
    if (directScalar !== undefined) return directScalar;
    if (!isRecord(value)) return undefined;
    const direct = firstScalar(value, ['partId', 'pickedPartId', 'targetPartId', 'partKey', 'sectionId', 'designPartId', 'id', 'key', 'path', 'name']);
    if (direct !== undefined) return direct;
    const nestedKeys = ['pickedPart', 'part', 'targetPart', 'target', 'section'];
    for (const key of nestedKeys) {
      if (value[key] !== undefined) {
        const nested = partIdOf(value[key]);
        if (nested !== undefined) return nested;
      }
    }
    return undefined;
  };
  const commentPartIdOf = (comment: Record<string, any>): string | undefined => {
    const direct = firstScalar(comment, ['partId', 'pickedPartId', 'targetPartId', 'partKey', 'sectionId', 'designPartId']);
    if (direct !== undefined) return direct;
    const nestedKeys = ['pickedPart', 'part', 'targetPart', 'target', 'section'];
    for (const key of nestedKeys) {
      if (comment[key] !== undefined) {
        const nested = partIdOf(comment[key]);
        if (nested !== undefined) return nested;
      }
    }
    return undefined;
  };
  const commentPartRecordOf = (comment: Record<string, any>): Record<string, any> | undefined => {
    const nestedKeys = ['pickedPart', 'part', 'targetPart', 'target', 'section'];
    for (const key of nestedKeys) {
      if (isRecord(comment[key])) return comment[key];
    }
    return undefined;
  };
  const revisionOf = (comment: Record<string, any>): number | undefined => firstNumeric(comment, ['threadRevision', 'revision', 'sequence', 'seq', 'threadSequence', 'version']);
  const timeOf = (comment: Record<string, any>): number | undefined => {
    const text = firstScalar(comment, ['createdAt', 'created_at', 'timestamp', 'time', 'updatedAt']);
    if (text === undefined) return undefined;
    const parsed = Date.parse(text);
    return Number.isFinite(parsed) ? parsed : undefined;
  };
  if (!isRecord(input)) fail('INVALID_COMMENT', 'Input must be an object.');
  const existingCommentsRaw = input.existingComments;
  const commentRaw = input.comment;
  const pickedPartRaw = input.pickedPart;
  const correlationIdRaw = input.correlationId;
  const authorizedRequestRaw = input.authorizedRequest;
  const existingDesignVersionsRaw = input.existingDesignVersions;
  if (!Array.isArray(existingCommentsRaw)) fail('INVALID_COMMENT', 'existingComments must be an array.');
  if (commentRaw === undefined || commentRaw === null) fail('INVALID_COMMENT', 'comment is required.');
  if (pickedPartRaw === undefined || pickedPartRaw === null || pickedPartRaw === '') fail('HOST_RECEIPT_MISMATCH', 'pickedPart is required.');
  const correlationId = scalarText(correlationIdRaw);
  if (correlationId === undefined) fail('HOST_RECEIPT_MISMATCH', 'correlationId is required.');
  if (!isRecord(authorizedRequestRaw)) fail('SCOPE_DENIED', 'authorizedRequest is required.');
  if (!Array.isArray(existingDesignVersionsRaw) || existingDesignVersionsRaw.length === 0) fail('PLAN_NOT_FOUND', 'existingDesignVersions must be a non-empty array.');
  let newComment: Record<string, any>;
  if (typeof commentRaw === 'string') {
    if (commentRaw.trim() === '') fail('INVALID_COMMENT', 'comment text is required.');
    newComment = { text: commentRaw };
  } else if (isRecord(commentRaw)) {
    const text = rawText(commentRaw);
    if (text === undefined) fail('INVALID_COMMENT', 'comment text is required.');
    newComment = { ...commentRaw };
    if (typeof newComment.text !== 'string' || newComment.text.trim() === '') newComment.text = text;
  } else {
    fail('INVALID_COMMENT', 'comment must be an object with text.');
  }
  const existingComments: Record<string, any>[] = [];
  for (const entry of existingCommentsRaw) {
    if (typeof entry === 'string') {
      if (entry.trim() === '') fail('INVALID_COMMENT', 'existing comment text is required.');
      existingComments.push({ text: entry });
    } else if (isRecord(entry)) {
      const text = rawText(entry);
      const copy = { ...entry };
      if (text !== undefined && (typeof copy.text !== 'string' || copy.text.trim() === '')) copy.text = text;
      existingComments.push(copy);
    } else {
      fail('INVALID_COMMENT', 'existingComments entries must be objects with text.');
    }
  }
  const authorizedRequest = authorizedRequestRaw;
  if (authorizedRequest.authorized === false) fail('SCOPE_DENIED', 'Request is not authorized.');
  if (typeof authorizedRequest.scopeCheck === 'string' && authorizedRequest.scopeCheck !== 'passed') fail('SCOPE_DENIED', 'Scope check did not pass.');
  const authCorrelationId = firstScalar(authorizedRequest, ['correlationId']);
  if (authCorrelationId !== undefined && authCorrelationId !== correlationId) fail('HOST_RECEIPT_MISMATCH', 'correlationId does not match authorizedRequest.');
  const receiptRaw = isRecord(authorizedRequest.hostReceipt) ? authorizedRequest.hostReceipt : (isRecord(authorizedRequest.receipt) ? authorizedRequest.receipt : undefined);
  if (receiptRaw !== undefined) {
    const receiptCorrelationId = firstScalar(receiptRaw, ['correlationId']);
    if (receiptCorrelationId !== undefined && receiptCorrelationId !== correlationId) fail('HOST_RECEIPT_MISMATCH', 'correlationId does not match host receipt.');
  }
  const authPlanId = scalarText(authorizedRequest.planId);
  const authPlanObjectId = isRecord(authorizedRequest.plan) ? scalarText(authorizedRequest.plan.id) : undefined;
  if (authPlanId !== undefined && authPlanObjectId !== undefined && authPlanId !== authPlanObjectId) fail('HOST_RECEIPT_MISMATCH', 'planId does not match authorizedRequest plan.');
  const commentPlanId = firstScalar(newComment, ['planId']);
  const firstExistingPlanId = existingComments.length > 0 ? firstScalar(existingComments[0] as Record<string, any>, ['planId']) : undefined;
  const firstDesignPlanId = existingDesignVersionsRaw.length > 0 && isRecord(existingDesignVersionsRaw[0]) ? firstScalar(existingDesignVersionsRaw[0] as Record<string, any>, ['planId']) : undefined;
  const planId = authPlanId ?? authPlanObjectId ?? commentPlanId ?? firstExistingPlanId ?? firstDesignPlanId;
  if (planId === undefined) fail('PLAN_NOT_FOUND', 'planId could not be determined.');
  if (commentPlanId !== undefined && commentPlanId !== planId) fail('HOST_RECEIPT_MISMATCH', 'comment planId does not match authorized plan.');
  const designVersions: Record<string, any>[] = [];
  for (const entry of existingDesignVersionsRaw) { if (isRecord(entry)) designVersions.push(entry); }
  const matchingVersions = designVersions.filter((entry) => {
    const entryPlanId = firstScalar(entry, ['planId']) ?? (isRecord(entry.plan) ? scalarText(entry.plan.id) : undefined);
    return entryPlanId === undefined || entryPlanId === planId;
  });
  if (matchingVersions.length === 0) fail('PLAN_NOT_FOUND', 'No design version exists for the authorized plan.');
  const sortedVersions = [...matchingVersions].sort((a, b) => {
    const aVersion = firstNumeric(a, ['version', 'designVersion']) ?? -1000000000;
    const bVersion = firstNumeric(b, ['version', 'designVersion']) ?? -1000000000;
    if (aVersion !== bVersion) return bVersion - aVersion;
    const aTime = timeOf(a) ?? 0;
    const bTime = timeOf(b) ?? 0;
    return bTime - aTime;
  });
  const currentVersion = sortedVersions[0] as Record<string, any>;
  const scopeRaw = isRecord(authorizedRequest.authorizedScope) ? authorizedRequest.authorizedScope : (isRecord(authorizedRequest.scope) ? authorizedRequest.scope : undefined);
  const accounts = scopeRaw !== undefined ? stringList(scopeRaw.accounts) : undefined;
  const authActorAccount = firstScalar(authorizedRequest, ['actorAccount', 'account']) ?? (isRecord(authorizedRequest.actor) ? firstScalar(authorizedRequest.actor, ['account', 'id']) : undefined);
  const commentAuthorAccount = firstScalar(newComment, ['authorAccount', 'actorAccount', 'author', 'createdBy']) ?? (isRecord(newComment.author) ? firstScalar(newComment.author, ['account', 'id']) : undefined) ?? (isRecord(newComment.actor) ? firstScalar(newComment.actor, ['account', 'id']) : undefined);
  if (accounts !== undefined && accounts.length > 0) {
    if (authActorAccount !== undefined && !accounts.includes(authActorAccount)) fail('SCOPE_DENIED', 'Actor account is outside the authorized scope.');
    if (commentAuthorAccount !== undefined && !accounts.includes(commentAuthorAccount)) fail('SCOPE_DENIED', 'Comment author is outside the authorized scope.');
  }
  const planIdsScope = scopeRaw !== undefined ? stringList(scopeRaw.planIds) : undefined;
  if (planIdsScope !== undefined && planIdsScope.length > 0 && !planIdsScope.includes(planId)) fail('SCOPE_DENIED', 'Plan is outside the authorized scope.');
  const operationsScope = scopeRaw !== undefined ? stringList(scopeRaw.operations) : undefined;
  const authOperation = firstScalar(authorizedRequest, ['operation', 'operationType']);
  if (operationsScope !== undefined && operationsScope.length > 0 && authOperation !== undefined && !operationsScope.includes(authOperation)) fail('SCOPE_DENIED', 'Operation is outside the authorized scope.');
  if (receiptRaw !== undefined) {
    const receiptPlanId = firstScalar(receiptRaw, ['planId']);
    if (receiptPlanId !== undefined && receiptPlanId !== planId) fail('HOST_RECEIPT_MISMATCH', 'Host receipt planId does not match authorized plan.');
    const receiptSha = firstScalar(receiptRaw, ['sha', 'commitSha']);
    const currentShaForReceipt = firstScalar(currentVersion, ['sha', 'commitSha']);
    if (receiptSha !== undefined && currentShaForReceipt !== undefined && receiptSha !== currentShaForReceipt) fail('HOST_RECEIPT_MISMATCH', 'Host receipt sha does not match current design version.');
  }
  const pickedPartId = partIdOf(pickedPartRaw);
  const commentPartId = commentPartIdOf(newComment);
  if (pickedPartId !== undefined && commentPartId !== undefined && pickedPartId !== commentPartId) fail('INVALID_COMMENT', 'Comment does not target the picked part.');
  const pickedRecord = isRecord(pickedPartRaw) ? pickedPartRaw : undefined;
  if (pickedRecord !== undefined) {
    if (pickedRecord.stale === true || pickedRecord.isCurrent === false || pickedRecord.current === false) fail('HOST_RECEIPT_MISMATCH', 'Picked part is stale.');
    const pickedPlanId = firstScalar(pickedRecord, ['planId']) ?? (isRecord(pickedRecord.plan) ? scalarText(pickedRecord.plan.id) : undefined);
    if (pickedPlanId !== undefined && pickedPlanId !== planId) fail('HOST_RECEIPT_MISMATCH', 'Picked part planId does not match authorized plan.');
  }
  const checkDesignReference = (source: Record<string, any> | undefined, checkVersion: boolean): void => {
    if (source === undefined) return;
    const nestedDesign = isRecord(source.designVersion) ? source.designVersion : undefined;
    const referencedId = firstScalar(source, ['designVersionId', 'designVersion_id', 'versionId']) ?? (nestedDesign !== undefined ? scalarText(nestedDesign.id) : undefined);
    if (referencedId !== undefined) {
      const found = matchingVersions.find((entry) => scalarText(entry.id) === referencedId);
      if (found === undefined || found !== currentVersion) fail('HOST_RECEIPT_MISMATCH', 'Picked part does not reference the current design version.');
    }
    const sha = firstScalar(source, ['sha', 'commitSha', 'designSha']) ?? (nestedDesign !== undefined ? firstScalar(nestedDesign, ['sha', 'commitSha']) : undefined);
    const currentSha = firstScalar(currentVersion, ['sha', 'commitSha']);
    if (sha !== undefined && currentSha !== undefined && sha !== currentSha) fail('HOST_RECEIPT_MISMATCH', 'Picked part sha does not match current design version.');
    const ref = firstScalar(source, ['ref', 'designRef', 'branchRef']);
    const currentRef = scalarText(currentVersion.ref);
    if (ref !== undefined && currentRef !== undefined && ref !== currentRef) fail('HOST_RECEIPT_MISMATCH', 'Picked part ref does not match current design version.');
    if (checkVersion) {
      const sourceVersion = firstNumeric(source, ['designVersion', 'version']);
      const currentVersionNumber = firstNumeric(currentVersion, ['version', 'designVersion']);
      if (sourceVersion !== undefined && currentVersionNumber !== undefined && sourceVersion !== currentVersionNumber) fail('HOST_RECEIPT_MISMATCH', 'Picked part version is not current.');
    }
  };
  checkDesignReference(pickedRecord, true);
  checkDesignReference(commentPartRecordOf(newComment), true);
  checkDesignReference(newComment, false);
  const targetPartId = pickedPartId ?? commentPartId;
  const groups = new Map<string, CommentGroup>();
  const addToGroup = (comment: Record<string, any>, index: number): void => {
    const partKey = commentPartIdOf(comment) ?? targetPartId ?? '__picked_part__';
    let group = groups.get(partKey);
    if (group === undefined) {
      group = { partId: partKey === '__picked_part__' ? undefined : partKey, entries: [] };
      groups.set(partKey, group);
    }
    group.entries.push({ comment, index, revision: revisionOf(comment), time: timeOf(comment) });
  };
  existingComments.forEach((comment, index) => addToGroup(comment, index));
  addToGroup(newComment, existingComments.length);
  const pickedCopy: unknown = isRecord(pickedPartRaw) ? { ...pickedPartRaw } : pickedPartRaw;
  const groupedComments = Array.from(groups.values()).map((group) => {
    const hasRevision = group.entries.some((entry) => entry.revision !== undefined);
    group.entries.sort((a, b) => {
      if (hasRevision) {
        const aRevision = a.revision ?? Number.NEGATIVE_INFINITY;
        const bRevision = b.revision ?? Number.NEGATIVE_INFINITY;
        if (aRevision !== bRevision) return aRevision - bRevision;
      }
      const aTime = a.time ?? Number.NEGATIVE_INFINITY;
      const bTime = b.time ?? Number.NEGATIVE_INFINITY;
      if (aTime !== bTime) return aTime - bTime;
      return a.index - b.index;
    });
    const output: Record<string, unknown> = {};
    output.partId = group.partId ?? null;
    if (targetPartId !== undefined && group.partId === targetPartId) output.pickedPart = pickedCopy;
    output.comments = group.entries.map((entry) => ({ ...entry.comment }));
    const revisions: number[] = [];
    for (const entry of group.entries) { if (entry.revision !== undefined) revisions.push(entry.revision); }
    if (revisions.length > 0) output.threadRevision = Math.max(...revisions);
    return output;
  });
  const changedParts: unknown[] = [];
  const seenChangedParts = new Set<string>();
  const addChangedPart = (value: unknown): void => {
    const key = partIdOf(value) ?? String(value);
    if (seenChangedParts.has(key)) return;
    seenChangedParts.add(key);
    changedParts.push(isRecord(value) ? { ...value } : value);
  };
  addChangedPart(pickedPartRaw);
  const extraPartKeys = ['changedParts', 'changedPartIds', 'editedParts', 'parts'];
  for (const key of extraPartKeys) {
    const extra = newComment[key];
    if (Array.isArray(extra)) { for (const item of extra) addChangedPart(item); }
    else if (extra !== undefined && key !== 'parts') addChangedPart(extra);
  }
  return { groupedComments, changedParts };
}

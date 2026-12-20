type AnyRecord = Record<string, unknown>;

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function isRecord(value: unknown): value is AnyRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined;
}

function boolValue(value: unknown): boolean | undefined {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === 'yes' || normalized === '1') return true;
    if (normalized === 'false' || normalized === 'no' || normalized === '0') return false;
  }
  return undefined;
}

function firstBool(record: AnyRecord, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const parsed = boolValue(record[key]);
    if (parsed !== undefined) return parsed;
  }
  return undefined;
}

function wildcardMatches(pattern: string, value: string): boolean {
  if (pattern === value || pattern === '*') return true;
  if (pattern.indexOf('*') === -1) return false;
  const parts = pattern.split('*');
  let position = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.length === 0) continue;
    const found = value.indexOf(part, position);
    if (found === -1) return false;
    if (i === 0 && found !== 0) return false;
    position = found + part.length;
  }
  const last = parts[parts.length - 1];
  if (last.length > 0 && !value.endsWith(last)) return false;
  return true;
}

function stringList(value: unknown): string[] {
  if (typeof value === 'string') {
    const out: string[] = [];
    const byComma = value.split(',');
    for (const chunk of byComma) {
      const bySemi = chunk.split(';');
      for (const part of bySemi) {
        const pieces = part.split(' ');
        for (const piece of pieces) {
          const trimmed = piece.trim();
          if (trimmed) out.push(trimmed);
        }
      }
    }
    return out;
  }
  if (Array.isArray(value)) {
    const out: string[] = [];
    for (const item of value) {
      if (typeof item === 'string' && item.trim()) out.push(item.trim());
    }
    return out;
  }
  return [];
}

function actorMatchesList(actor: string, list: string[]): boolean {
  return list.some((entry) => wildcardMatches(entry, actor));
}

function isActorAuthorized(actor: string, scope: unknown): boolean {
  if (typeof scope === 'string') return actorMatchesList(actor, stringList(scope));
  if (Array.isArray(scope)) {
    for (const entry of scope) {
      if (typeof entry === 'string' && wildcardMatches(entry.trim(), actor)) return true;
      if (isRecord(entry)) {
        const entryActor = asNonEmptyString(entry.actor) ?? asNonEmptyString(entry.id) ?? asNonEmptyString(entry.principal) ?? asNonEmptyString(entry.name);
        if (entryActor && wildcardMatches(entryActor, actor)) return true;
        const nested = stringList(entry.actors).concat(stringList(entry.allowedActors), stringList(entry.members));
        if (nested.length > 0 && actorMatchesList(actor, nested)) return true;
      }
    }
    return false;
  }
  if (isRecord(scope)) {
    const actorListFields = ['actors', 'allowedActors', 'members', 'principals', 'users', 'allowed', 'actorIds'];
    let sawActorList = false;
    for (const field of actorListFields) {
      if (field in scope) {
        sawActorList = true;
        if (actorMatchesList(actor, stringList(scope[field]))) return true;
        const raw = scope[field];
        if (Array.isArray(raw)) {
          for (const entry of raw) {
            if (isRecord(entry)) {
              const entryActor = asNonEmptyString(entry.actor) ?? asNonEmptyString(entry.id) ?? asNonEmptyString(entry.principal);
              if (entryActor && wildcardMatches(entryActor, actor)) return true;
            }
          }
        }
      }
    }
    if (sawActorList) return false;
    const singular = asNonEmptyString(scope.actor) ?? asNonEmptyString(scope.actorId) ?? asNonEmptyString(scope.principal) ?? asNonEmptyString(scope.subject);
    if (singular) return wildcardMatches(singular, actor);
    const actions = stringList(scope.actions).concat(stringList(scope.action), stringList(scope.scopes), stringList(scope.scope), stringList(scope.permissions));
    if (actions.length > 0) {
      return actions.some((action) => {
        const lowered = action.toLowerCase();
        return lowered.includes('outgoing-drafts') || lowered.includes('send') || lowered.includes('draft') || lowered.includes('post') || lowered.includes('*');
      });
    }
    return true;
  }
  return false;
}

function containsCorrelation(list: unknown, correlationId: string): boolean {
  if (!Array.isArray(list)) return false;
  return list.some((item) => item === correlationId || (isRecord(item) && (item.correlationId === correlationId || item.id === correlationId)));
}

function indicatesPriorEmission(record: AnyRecord, correlationId: string): boolean {
  const flag = firstBool(record, ['alreadyEmitted', 'already_emitted', 'duplicate', 'isDuplicate', 'consumed', 'alreadySent', 'already_sent', 'replayed', 'wasEmitted', 'hasBeenEmitted', 'priorEmission']);
  if (flag === true) return true;
  const status = (asNonEmptyString(record.status) ?? '').trim().toLowerCase();
  if (['consumed', 'duplicate', 'replayed', 'already_emitted', 'already-emitted', 'already_sent', 'already-sent', 'alreadyemitted'].includes(status)) return true;
  const listFields = ['emittedCorrelationIds', 'alreadyEmittedCorrelationIds', 'priorCorrelationIds', 'consumedCorrelationIds', 'sentCorrelationIds', 'previousCorrelationIds', 'priorEmittedCorrelationIds', 'emittedIntents', 'priorEmittedIntents', 'previousSendIntents'];
  for (const field of listFields) {
    if (containsCorrelation(record[field], correlationId)) return true;
  }
  const singularFields = ['alreadyEmittedCorrelationId', 'priorCorrelationId', 'previousCorrelationId'];
  for (const field of singularFields) {
    if (asNonEmptyString(record[field]) === correlationId) return true;
  }
  const countFields = ['priorEmissionCount', 'previousEmissionCount'];
  for (const field of countFields) {
    const count = record[field];
    if (typeof count === 'number' && count > 0) return true;
  }
  return false;
}

export async function executeEmitSendIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) fail('NOT_APPROVED', 'input must be an object with tap Send approval');
  const updatedDraft = input.updatedDraft;
  if (!isRecord(updatedDraft)) fail('NOT_APPROVED', 'updatedDraft is missing');
  const draftId = asNonEmptyString(updatedDraft.id);
  const recipient = asNonEmptyString(updatedDraft.recipient);
  if (!draftId || !recipient) fail('NOT_APPROVED', 'updatedDraft id and recipient are missing');
  const subject = typeof updatedDraft.subject === 'string' ? updatedDraft.subject : '';
  const body = typeof updatedDraft.body === 'string' ? updatedDraft.body : '';
  const draftStatus = asNonEmptyString(updatedDraft.status) ?? 'draft';
  const draftActor = asNonEmptyString(updatedDraft.actor);
  const approvalRaw = input.approval;
  const sendRaw = input.send;
  const actor = asNonEmptyString(input.actor) ?? draftActor;
  const correlationId = asNonEmptyString(input.correlationId);
  let approvalRecord: AnyRecord | undefined;
  let approvedFlag: boolean | undefined;
  let confirmedFlag: boolean | undefined;
  if (approvalRaw === undefined || approvalRaw === null) {
    fail('NOT_APPROVED', 'tap Send approval is missing');
  } else if (typeof approvalRaw === 'boolean') {
    approvedFlag = approvalRaw;
    confirmedFlag = approvalRaw;
  } else if (typeof approvalRaw === 'string') {
    const normalized = approvalRaw.trim().toLowerCase();
    if (['approved', 'confirmed', 'tap_send', 'tap-send', 'send', 'granted', 'yes', 'true'].includes(normalized)) {
      approvedFlag = true;
      confirmedFlag = true;
    } else if (['pending', 'unconfirmed', 'awaiting', 'awaiting_confirmation', 'pending_confirmation'].includes(normalized)) {
      approvedFlag = true;
      confirmedFlag = false;
    } else {
      approvedFlag = false;
    }
  } else if (isRecord(approvalRaw)) {
    approvalRecord = approvalRaw;
    const approvalStatus = (asNonEmptyString(approvalRaw.status) ?? '').trim().toLowerCase();
    const pendingStatuses = ['pending', 'unconfirmed', 'awaiting', 'awaiting_confirmation', 'pending_confirmation'];
    const explicitApproved = firstBool(approvalRaw, ['approved', 'tapSend', 'tap_send', 'tapSendApproved', 'sendApproved', 'approvedTapSend']);
    const explicitTap = firstBool(approvalRaw, ['tapSend', 'tap_send', 'tapSendApproved']);
    if (explicitApproved === false || explicitTap === false) {
      approvedFlag = false;
    } else if (explicitApproved === true) {
      approvedFlag = true;
    } else if (['approved', 'confirmed', 'tap_send', 'tap-send', 'granted', 'send_approved'].includes(approvalStatus)) {
      approvedFlag = true;
    } else if (pendingStatuses.includes(approvalStatus)) {
      approvedFlag = true;
    } else {
      approvedFlag = undefined;
    }
    confirmedFlag = firstBool(approvalRaw, ['confirmed', 'isConfirmed', 'confirmationConfirmed', 'tapConfirmed']);
    if (confirmedFlag === undefined && pendingStatuses.includes(approvalStatus)) confirmedFlag = false;
  } else {
    fail('NOT_APPROVED', 'tap Send approval is missing');
  }
  if (!approvedFlag) fail('NOT_APPROVED', 'tap Send was not approved');
  const sendRecord = isRecord(sendRaw) ? sendRaw : undefined;
  if (sendRaw === undefined || sendRaw === null || sendRaw === false) fail('NOT_APPROVED', 'send action is missing after tap Send approval');
  if (sendRecord) {
    const sendTap = firstBool(sendRecord, ['tapSend', 'tap_send', 'approved', 'sendApproved']);
    if (sendTap === false) fail('NOT_APPROVED', 'tap Send was not approved');
  } else if (typeof sendRaw === 'string') {
    const normalizedSend = sendRaw.trim().toLowerCase();
    if (['false', 'no', 'none', 'cancel', 'denied', 'rejected'].includes(normalizedSend)) fail('NOT_APPROVED', 'tap Send was not approved');
  }
  if (confirmedFlag === false) fail('UNCONFIRMED', 'approval is not confirmed');
  if (!actor) fail('SCOPE_DENIED', 'actor is missing');
  if (draftActor && draftActor !== actor) fail('SCOPE_DENIED', 'actor does not match the draft actor');
  if (!isActorAuthorized(actor, input.authorizedScope)) fail('SCOPE_DENIED', 'actor is outside authorizedScope');
  if (!correlationId) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'correlationId is missing');
  const receiptCandidates: unknown[] = [];
  if (approvalRecord) {
    if (approvalRecord.hostReceipt !== undefined) receiptCandidates.push(approvalRecord.hostReceipt);
    if (approvalRecord.receipt !== undefined) receiptCandidates.push(approvalRecord.receipt);
    if (approvalRecord.host_receipt !== undefined) receiptCandidates.push(approvalRecord.host_receipt);
  }
  if (input.hostReceipt !== undefined) receiptCandidates.push(input.hostReceipt);
  if (input.receipt !== undefined) receiptCandidates.push(input.receipt);
  if (sendRecord && sendRecord.hostReceipt !== undefined) receiptCandidates.push(sendRecord.hostReceipt);
  if (sendRecord && sendRecord.receipt !== undefined) receiptCandidates.push(sendRecord.receipt);
  let receiptCorrelationId: string | undefined;
  let receiptRecord: AnyRecord | undefined;
  if (receiptCandidates.length > 0) {
    const receipt = receiptCandidates[0];
    if (typeof receipt === 'string') {
      receiptCorrelationId = asNonEmptyString(receipt);
    } else if (isRecord(receipt)) {
      receiptRecord = receipt;
      receiptCorrelationId = asNonEmptyString(receipt.correlationId) ?? asNonEmptyString(receipt.correlation_id) ?? asNonEmptyString(receipt.id);
    } else {
      fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'host receipt is missing or mismatched');
    }
    if (!receiptCorrelationId) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'host receipt for correlationId is missing');
    if (receiptCorrelationId !== correlationId) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'host receipt correlationId does not match correlationId');
  } else {
    const fallback = (approvalRecord ? (asNonEmptyString(approvalRecord.correlationId) ?? asNonEmptyString(approvalRecord.correlation_id)) : undefined) ?? (sendRecord ? (asNonEmptyString(sendRecord.correlationId) ?? asNonEmptyString(sendRecord.correlation_id)) : undefined) ?? asNonEmptyString(input.correlationReceipt);
    if (!fallback) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'host receipt for correlationId is missing');
    if (fallback !== correlationId) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'host receipt correlationId does not match correlationId');
    receiptCorrelationId = fallback;
  }
  const duplicateSources: (AnyRecord | undefined)[] = [input, sendRecord, approvalRecord, receiptRecord];
  if (duplicateSources.some((source) => source !== undefined && indicatesPriorEmission(source, correlationId))) fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'correlationId was already emitted; refusing to send twice');
  const sendIntent = {
    type: 'EmitSendIntent',
    intentType: 'EmitSendIntent',
    contract: 'POST /api/outgoing-drafts',
    action: 'POST /api/outgoing-drafts',
    method: 'POST',
    endpoint: '/api/outgoing-drafts',
    actor: actor,
    authorizedScope: input.authorizedScope ?? null,
    correlationId: correlationId,
    draftId: draftId,
    recipient: recipient,
    subject: subject,
    body: body,
    draftStatus: draftStatus,
    draft: {
      id: draftId,
      actor: draftActor ?? actor,
      recipient: recipient,
      subject: subject,
      body: body,
      status: draftStatus,
      createdAt: asNonEmptyString(updatedDraft.createdAt) ?? null,
      updatedAt: asNonEmptyString(updatedDraft.updatedAt) ?? null,
    },
    approval: { approved: true, tapSend: true, confirmed: confirmedFlag !== false },
    hostReceiptCorrelationId: receiptCorrelationId ?? null,
    payload: {
      draftId: draftId,
      recipient: recipient,
      subject: subject,
      body: body,
      actor: actor,
      correlationId: correlationId,
    },
  };
  return { sendIntent: sendIntent } as Record<string, unknown>;
}

type Rec = Record<string, unknown>;
function failWith(code: string, detail: string): never {
  const err = new Error(code + ': ' + detail) as Error & { code: string };
  err.code = code;
  throw err;
}
function asRec(v: unknown): Rec | undefined {
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) return v as Rec;
  return undefined;
}
function pickString(rec: Rec, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return undefined;
}
function pickStringArray(rec: Rec, keys: string[]): string[] | undefined {
  for (const k of keys) {
    const v = rec[k];
    if (Array.isArray(v)) {
      const out: string[] = [];
      for (const item of v) {
        if (typeof item === 'string' && item.trim() !== '') out.push(item.trim());
      }
      return out;
    }
    if (typeof v === 'string' && v.trim() !== '') {
      const out = v.split(',').map((s) => s.trim()).filter((s) => s !== '');
      if (out.length > 0) return out;
    }
  }
  return undefined;
}
function pickNumber(rec: Rec, keys: string[]): number | undefined {
  for (const k of keys) {
    const v = rec[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v.trim());
      if (Number.isFinite(n)) return n;
    }
  }
  return undefined;
}
function norm(s: string | undefined): string {
  return s ? s.trim().toLowerCase() : '';
}
function hasNonEmpty(v: unknown): boolean {
  if (typeof v === 'string') return v.trim() !== '';
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === 'object' && v !== null) return Object.keys(v as Rec).length > 0;
  return v === true;
}
function findReceipt(value: unknown, depth: number): unknown {
  if (depth > 5 || typeof value !== 'object' || value === null) return undefined;
  if (Array.isArray(value)) {
    for (const item of value) {
      const f = findReceipt(item, depth + 1);
      if (f !== undefined) return f;
    }
    return undefined;
  }
  const rec = value as Rec;
  const direct = ['hostReceipt', 'host_receipt', 'receipt', 'hostReceiptId', 'receiptId', 'hubReceipt', 'syncReceipt', 'hostAck', 'hostAckId', 'hostAcknowledgement', 'hostAcknowledgment', 'ackReceipt', 'inboxReceipt', 'pickupReceipt', 'hostConfirmation', 'hostConfirmationId', 'confirmation', 'confirmationId', 'hubReceiptId', 'syncReceiptId', 'chiefInboxReceipt'];
  for (const k of direct) {
    if (hasNonEmpty(rec[k])) return rec[k];
  }
  for (const k of Object.keys(rec)) {
    const lk = k.toLowerCase();
    if ((lk.includes('receipt') || lk.includes('acknowledg') || lk.includes('confirmation') || lk.includes('hostack') || lk.includes('hostref') || lk === 'ack' || lk === 'proof' || lk === 'evidence') && hasNonEmpty(rec[k])) return rec[k];
  }
  const hostRec = asRec(rec['host']);
  if (hostRec && pickString(hostRec, ['id', 'reference', 'ref', 'receiptId'])) return hostRec;
  for (const k of Object.keys(rec)) {
    const f = findReceipt(rec[k], depth + 1);
    if (f !== undefined) return f;
  }
  return undefined;
}
export async function executePrepareScopedTypedIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const wrapper = asRec(input) ?? {};
  const td = asRec(wrapper['triageDecision']) ?? wrapper;
  const correlationId = pickString(td, ['correlationId', 'correlation_id', 'correlationID', 'correlation']) ?? pickString(wrapper, ['correlationId', 'correlation_id', 'correlationID', 'correlation']);
  if (!correlationId) failWith('MISSING_CORRELATION_ID', 'triage decision has no correlation id');
  const dispKind = norm(pickString(td, ['disposition']));
  const triageKind = norm(pickString(td, ['triage']));
  const routeKind = norm(pickString(td, ['route']));
  const markers = [dispKind, triageKind, routeKind];
  if (markers.some((m) => m.includes('out_of_scope') || m.includes('out-of-scope') || m === 'unsupported' || m === 'arbitrary')) {
    failWith('OUT_OF_SCOPE', 'action is outside the scoped ack and tick intents');
  }
  let ackHint = false;
  let tickHint = false;
  const actionRaw = pickString(td, ['action', 'requestedAction', 'intendedAction', 'desiredAction', 'operation', 'intent']);
  if (actionRaw) {
    const a = actionRaw.toLowerCase();
    if (a.includes('/sync/chief/ack') || a === 'ack' || a.includes('chief_ack') || a.includes('chief-ack') || a.includes('chief_outbox')) {
      ackHint = true;
    } else if (a.includes('/sync/chief/tick') || a === 'tick' || a.includes('chief_tick') || a.includes('chief-tick') || a.includes('to_daniel') || a.includes('decision_for_daniel')) {
      tickHint = true;
    } else if (a.includes('typed_intent') || a.includes('triage') || a === 'hold' || a === 'hold_and_alert' || a === 'answer' || a === 'review' || a === 'check' || a === 'route' || a === 'escalate') {
      if (a === 'answer') ackHint = true;
      if (a === 'escalate') tickHint = true;
    } else {
      failWith('OUT_OF_SCOPE', 'action is outside the scoped ack and tick intents');
    }
  }
  const endpointRaw = pickString(td, ['endpoint', 'requestPath', 'url', 'path']);
  if (endpointRaw) {
    const e = endpointRaw.toLowerCase();
    if (e.endsWith('/sync/chief/ack')) {
      ackHint = true;
    } else if (e.endsWith('/sync/chief/tick')) {
      tickHint = true;
    } else if (e.startsWith('/') || e.includes('://')) {
      failWith('OUT_OF_SCOPE', 'path is outside the scoped ack and tick intents');
    } else if (e.includes('chief_outbox')) {
      ackHint = true;
    } else if (e.includes('daniel')) {
      tickHint = true;
    }
  }
  const authorizedScope = pickStringArray(td, ['authorizedScope', 'authorized_scope', 'authorisedScope', 'scope', 'scopes']);
  if (authorizedScope && (authorizedScope.length === 0 || !authorizedScope.includes('harness-hub:sync'))) {
    failWith('OUT_OF_SCOPE', 'authorized scope lacks harness-hub:sync');
  }
  const requestedScope = pickStringArray(td, ['requestedScope', 'requested_scope']);
  if (requestedScope && authorizedScope) {
    const allowedVocab = ['chief_inbox:read', 'chief_inbox:write', 'chief_outbox:read', 'chief_outbox:write', 'harness-hub:sync', 'harness-hub:read', 'chief:ack', 'chief:tick'];
    for (const entry of requestedScope) {
      if (!authorizedScope.includes(entry) && !allowedVocab.includes(entry)) {
        failWith('OUT_OF_SCOPE', 'requested scope is outside the authorized scope');
      }
    }
  }
  const answerKeys = ['answer', 'proposedAnswer', 'draftAnswer', 'answerDraft', 'answerBody', 'chiefAnswer', 'response', 'reply', 'responseText'];
  let answerText = pickString(td, answerKeys);
  if (!answerText) {
    for (const nk of ['decision', 'payload']) {
      const n = asRec(td[nk]);
      if (!n) continue;
      const found = pickString(n, answerKeys);
      if (found) { answerText = found; break; }
    }
  }
  const questionKeys = ['question', 'decisionQuestion', 'originalQuestion', 'inboxQuestion', 'prompt', 'message', 'text'];
  let question = pickString(td, questionKeys);
  if (!question) {
    for (const nk of ['inboxItem', 'item', 'decision', 'payload', 'chiefInboxItem', 'sourceItem']) {
      const n = asRec(td[nk]);
      if (!n) continue;
      const found = pickString(n, questionKeys);
      if (found) { question = found; break; }
    }
  }
  const danielMarkers = ['needs_daniel', 'needs-daniel', 'decision_for_daniel', 'real_decision', 'daniel', 'escalate_to_daniel', 'send_to_daniel'];
  const answerMarkers = ['answerable_by_chief_of_staff', 'answerable', 'chief_of_staff', 'answer_by_chief_of_staff'];
  const isDaniel = td['decisionForDaniel'] === true || td['needsDaniel'] === true || td['needs_daniel'] === true || danielMarkers.includes(dispKind) || danielMarkers.includes(triageKind) || danielMarkers.includes(routeKind);
  const isAnswerable = td['answerableByChiefOfStaff'] === true || td['answerable_by_chief_of_staff'] === true || answerMarkers.includes(dispKind) || answerMarkers.includes(triageKind) || answerMarkers.includes(routeKind);
  let mode: 'ack' | 'tick' = 'tick';
  if (ackHint) mode = 'ack';
  else if (tickHint) mode = 'tick';
  else if (isDaniel) mode = 'tick';
  else if (isAnswerable) mode = 'ack';
  else if (answerText) mode = 'ack';
  if (!question) failWith('EMPTY_QUESTION', 'triage decision has no question');
  let away = false;
  for (const k of Object.keys(td)) {
    if (k.toLowerCase().includes('away') && td[k] === true) away = true;
  }
  const statusWords = ['away', 'unavailable', 'out_of_office', 'out-of-office', 'offline'];
  const statusRaw = norm(pickString(td, ['chiefOfStaffStatus', 'chiefStatus', 'availability', 'presence', 'chiefOfStaffAvailability', 'status']));
  if (statusWords.includes(statusRaw)) away = true;
  const cos = asRec(td['chiefOfStaff']) ?? asRec(td['chief_of_staff']);
  if (cos) {
    if (cos['away'] === true) away = true;
    const cs = norm(pickString(cos, ['status', 'availability', 'presence']));
    if (statusWords.includes(cs)) away = true;
  }
  let immediate = false;
  for (const k of Object.keys(td)) {
    if (k.toLowerCase().includes('immediate') && td[k] === true) immediate = true;
  }
  const urgency = norm(pickString(td, ['urgency', 'priority']));
  if (urgency === 'immediate' || urgency === 'urgent') immediate = true;
  const alertPick = pickNumber(td, ['alertAfterMinutes', 'alertDelayMinutes', 'holdMinutes', 'delayMinutes', 'alertAfter']);
  const alertAfterMinutes = alertPick !== undefined && alertPick > 0 ? alertPick : 30;
  const holdUntil = pickString(td, ['holdUntil', 'hold_until', 'resumeAt']);
  const heldFlag = td['held'] === true || td['hold'] === true || td['defer'] === true || hasNonEmpty(td['holdUntil']) || alertPick !== undefined;
  let hold = false;
  if (mode === 'tick' && away) {
    if (immediate) failWith('CHIEF_OF_STAFF_AWAY', 'immediate sending is not available while chief of staff is away');
    hold = true;
  } else if (mode === 'tick' && heldFlag) {
    hold = true;
  }
  const receipt = findReceipt(wrapper, 0);
  if (receipt === undefined && mode === 'tick' && !hold) failWith('MISSING_HOST_RECEIPT', 'triage decision has no host receipt');
  let hostReceiptId: string | undefined;
  if (typeof receipt === 'string') {
    hostReceiptId = receipt;
  } else {
    const rr = asRec(receipt);
    if (rr) hostReceiptId = pickString(rr, ['id', 'receiptId', 'reference', 'ref']);
  }
  const source = pickString(td, ['source']) ?? 'chief_inbox';
  const actor = pickString(td, ['actor']) ?? 'chief-of-staff';
  const scopeList = ['harness-hub:sync'];
  const base: Rec = {
    correlationId,
    question,
    source,
    actor,
    scope: scopeList,
    scopes: scopeList,
    authorizedScope: authorizedScope ?? scopeList,
    hostReceipt: receipt,
  };
  if (hostReceiptId) base['hostReceiptId'] = hostReceiptId;
  let typedIntent: Rec;
  if (mode === 'ack') {
    const answer = answerText ?? '';
    typedIntent = {
      ...base,
      kind: 'chief_ack',
      intentType: 'chief_ack',
      type: 'chief_ack',
      tool: 'harness-hub.sync',
      operation: 'POST /sync/chief/ack',
      method: 'POST',
      endpoint: '/sync/chief/ack',
      path: '/sync/chief/ack',
      target: 'chief_outbox',
      destination: 'chief_outbox',
      recipient: 'chief_outbox',
      answer,
      held: false,
      hold: false,
      sendImmediately: true,
      immediate: true,
      payload: { correlationId, question, answer, source, actor, endpoint: '/sync/chief/ack', method: 'POST', target: 'chief_outbox' },
    };
  } else if (hold) {
    typedIntent = {
      ...base,
      kind: 'chief_tick_hold',
      intentType: 'hold_and_alert',
      type: 'hold_and_alert',
      action: 'hold_and_alert',
      tool: 'harness-hub.sync',
      operation: 'POST /sync/chief/tick',
      method: 'POST',
      endpoint: '/sync/chief/tick',
      path: '/sync/chief/tick',
      target: 'daniel',
      destination: 'daniel',
      recipient: 'daniel',
      decisionForDaniel: true,
      needsDaniel: true,
      held: true,
      hold: true,
      sendImmediately: false,
      immediate: false,
      alertAfterMinutes,
      alertAfter: 'PT' + String(alertAfterMinutes) + 'M',
      chiefOfStaffAway: away,
      payload: { correlationId, question, held: true, sendImmediately: false, alertAfterMinutes, endpoint: '/sync/chief/tick', method: 'POST', target: 'daniel' },
    };
    if (holdUntil) typedIntent['holdUntil'] = holdUntil;
  } else {
    typedIntent = {
      ...base,
      kind: 'chief_tick',
      intentType: 'chief_tick',
      type: 'chief_tick',
      tool: 'harness-hub.sync',
      operation: 'POST /sync/chief/tick',
      method: 'POST',
      endpoint: '/sync/chief/tick',
      path: '/sync/chief/tick',
      target: 'daniel',
      destination: 'daniel',
      recipient: 'daniel',
      decisionForDaniel: true,
      needsDaniel: true,
      held: false,
      hold: false,
      sendImmediately: true,
      immediate: true,
      payload: { correlationId, question, decisionForDaniel: true, needsDaniel: true, endpoint: '/sync/chief/tick', method: 'POST', target: 'daniel' },
    };
  }
  return { typedIntent };
}
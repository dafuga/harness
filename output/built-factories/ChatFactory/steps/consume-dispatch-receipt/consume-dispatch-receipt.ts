type Obj = Record<string, unknown>;

function asObject(value: unknown): Obj | null {
  if (typeof value === 'string') {
    const t = value.trim();
    if (t.startsWith('{')) {
      try {
        const parsed: unknown = JSON.parse(t);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed as Obj;
      } catch {
        return null;
      }
    }
    return null;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) return value as Obj;
  return null;
}

function pick(obj: Obj, keys: string[]): unknown {
  for (const k of keys) {
    if (obj[k] !== undefined) return obj[k];
  }
  return undefined;
}

function firstString(obj: Obj, keys: string[]): string {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
}

function textFrom(obj: Obj | null): string {
  if (!obj) return '';
  const keys = ['text', 'transcribedText', 'message', 'body', 'content', 'sourceText'];
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  return '';
}

function idsFrom(obj: Obj, keys: string[]): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === 'string' && v.trim() !== '') out.push(v.trim());
    else if (typeof v === 'number') out.push(String(v));
  }
  return out;
}

function normalizeState(raw: string): string | null {
  const n = raw.toLowerCase().trim().replace(/_/g, '-').replace(/\s+/g, ' ');
  if (n.includes('not-sent')) return 'failed';
  if (n.includes('send-failed') || n.includes('delivery-failed') || n === 'failed' || n === 'failure' || n === 'error' || n === 'rejected' || n === 'undelivered' || n === 'bounced') return 'failed';
  if (n.includes('accepted')) return 'accepted for delivery';
  if (n === 'queued') return 'accepted for delivery';
  if (n.includes('sending') || n.includes('dispatching') || n === 'pending' || n === 'in-flight' || n === 'in flight' || n === 'submitted') return 'sending';
  if (n === 'sent' || n === 'delivered' || n.includes('send-succeeded') || n.includes('succeeded') || n === 'success' || n === 'successful' || n === 'complete' || n === 'completed' || n === 'done' || n.includes('delivery-complete')) return 'sent';
  if (n.includes('failed')) return 'failed';
  if (n.includes('sent') || n.includes('delivered')) return 'sent';
  return null;
}

function receiptState(receipt: Obj): string | null {
  const errCode = firstString(receipt, ['errorCode', 'error-code', 'failureCode', 'code']).toLowerCase().replace(/_/g, '-');
  if (errCode.includes('send-failed') || errCode === 'failed') return 'failed';
  const statusKeys = ['status', 'state', 'messageState', 'message-state', 'deliveryStatus', 'deliveryState', 'receiptStatus', 'dispatchStatus', 'outcome', 'result', 'phase'];
  for (const k of statusKeys) {
    const v = receipt[k];
    if (typeof v === 'string') {
      const s = normalizeState(v);
      if (s) {
        if (s === 'sent' && receipt['sent'] === false) return 'sending';
        return s;
      }
    } else {
      const nested = asObject(v);
      if (nested) {
        const s2 = receiptState(nested);
        if (s2) return s2;
      }
    }
  }
  const nestedKeys = ['receipt', 'dispatch', 'delivery', 'dispatchReceipt'];
  for (const k of nestedKeys) {
    const nested = asObject(receipt[k]);
    if (nested) {
      const s3 = receiptState(nested);
      if (s3) return s3;
    }
  }
  const errVal = receipt['error'];
  if (errVal === true) return 'failed';
  if (typeof errVal === 'string' && errVal.trim() !== '') return 'failed';
  if (errVal && typeof errVal === 'object') return 'failed';
  if (firstString(receipt, ['failureReason', 'failReason']) !== '') return 'failed';
  if (receipt['failed'] === true) return 'failed';
  if (receipt['sent'] === true) return 'sent';
  if (receipt['accepted'] === true) return 'accepted for delivery';
  if (receipt['sending'] === true) return 'sending';
  if (receipt['dispatched'] === true) return 'accepted for delivery';
  return null;
}

function isFatalOwner(owner: Obj | null): boolean {
  if (!owner) return false;
  if (owner['fatal'] === true || owner['isFatal'] === true || owner['fatalError'] === true) return true;
  const sev = owner['severity'];
  if (typeof sev === 'string' && sev.toLowerCase() === 'fatal') return true;
  return false;
}

function hasFatal(input: Obj, sendRequest: Obj | null, receipt: Obj): boolean {
  if (isFatalOwner(receipt) || isFatalOwner(sendRequest) || isFatalOwner(input)) return true;
  const errObj = asObject(receipt['error']);
  if (isFatalOwner(errObj)) return true;
  const owners: (Obj | null)[] = [input, sendRequest, receipt];
  for (const owner of owners) {
    if (!owner) continue;
    const actions = owner['$actions'];
    if (Array.isArray(actions)) {
      for (const a of actions) {
        const ao = asObject(a);
        if (isFatalOwner(ao)) return true;
      }
    }
  }
  return false;
}

export async function executeConsumeDispatchReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  const root: Obj = input && typeof input === 'object' ? input : {};
  const sendRaw = pick(root, ['send-request', 'sendRequest', 'send_request', 'request']);
  const receiptRaw = pick(root, ['dispatch-receipt', 'dispatchReceipt', 'dispatch_receipt', 'receipt', 'dispatch']);
  let sendRequest: Obj | null = asObject(sendRaw);
  let messageSources: Obj[] = [];
  if (Array.isArray(sendRaw)) {
    for (const item of sendRaw) {
      const o = asObject(item);
      if (o) messageSources.push(o);
    }
    if (messageSources.length > 0) sendRequest = messageSources[0];
  }
  if (!sendRequest && typeof sendRaw === 'string' && sendRaw.trim() !== '') sendRequest = { text: sendRaw };
  if (!sendRequest && (root['text'] !== undefined || root['transcribedText'] !== undefined || root['messageId'] !== undefined)) sendRequest = root;
  if (messageSources.length === 0 && sendRequest) messageSources = [sendRequest];
  let receipt: Obj | null = asObject(receiptRaw);
  if (!receipt && typeof receiptRaw === 'string' && receiptRaw.trim() !== '') receipt = { status: receiptRaw };
  const text = textFrom(sendRequest);
  const stableId = sendRequest ? firstString(sendRequest, ['messageId', 'stableMessageId', 'id', 'sourceId']) : '';
  function buildOutputs(state: string): Obj {
    const messages: Obj[] = [];
    const sources = messageSources.length > 0 ? messageSources : (sendRequest ? [sendRequest] : []);
    let idx = 0;
    for (const src of sources) {
      const m: Obj = {};
      for (const k of Object.keys(src)) m[k] = src[k];
      const localId = firstString(src, ['messageId', 'stableMessageId', 'id', 'sourceId']) || stableId;
      if (localId) {
        m['id'] = localId;
        m['messageId'] = localId;
        m['stableMessageId'] = localId;
        m['sourceId'] = localId;
      }
      const t = textFrom(src) || text;
      if (t) m['text'] = t;
      m['status'] = state;
      m['message-state'] = state;
      m['state'] = state;
      m['index'] = idx;
      m['order'] = idx;
      messages.push(m);
      idx += 1;
    }
    let retry: Obj | null = null;
    if (state === 'failed') {
      retry = { type: 'retry-intent', intent: 'retry', action: 'retry', label: 'Try again', title: 'Try again', text: 'Try again', messageId: stableId, stableMessageId: stableId, id: stableId, unsentText: text, 'unsent-text': text };
    }
    return { 'messages-in-order': messages, 'message-state': state, 'unsent-text': state === 'sent' ? '' : text, 'retry-intent': retry };
  }
  function fail(code: string, message: string, outputs: Obj): never {
    const e = new Error(message) as Error & Record<string, unknown>;
    e['code'] = code;
    e['outputs'] = outputs;
    e['message-state'] = outputs['message-state'];
    e['messages-in-order'] = outputs['messages-in-order'];
    e['unsent-text'] = outputs['unsent-text'];
    e['retry-intent'] = outputs['retry-intent'];
    throw e;
  }
  if (!sendRequest) fail('SEND_FAILED', 'Missing send-request input.', buildOutputs('failed'));
  if (!text || text.trim() === '') fail('SEND_FAILED', 'Missing message text in send-request.', buildOutputs('failed'));
  if (!receipt) fail('MISSING_SENT_RECEIPT', 'Missing dispatch-receipt input; message cannot be marked sent.', buildOutputs('failed'));
  const sendIds = idsFrom(sendRequest as Obj, ['messageId', 'stableMessageId', 'message-id', 'stable-message-id', 'sourceId', 'id']);
  const receiptIds = idsFrom(receipt as Obj, ['messageId', 'stableMessageId', 'message-id', 'stable-message-id', 'sentMessageId', 'targetMessageId', 'forMessageId', 'sourceId']);
  if (sendIds.length > 0 && receiptIds.length > 0 && !receiptIds.some((id) => sendIds.includes(id))) {
    fail('CROSS_CONTEXT_RELAY', 'Dispatch receipt does not match the send-request message.', buildOutputs('failed'));
  }
  const contextKeys = ['contextId', 'conversationId', 'channelId', 'context'];
  for (const k of contextKeys) {
    const a = firstString(sendRequest as Obj, [k]);
    const b = firstString(receipt as Obj, [k]);
    if (a !== '' && b !== '' && a !== b) fail('CROSS_CONTEXT_RELAY', 'Dispatch receipt belongs to a different context.', buildOutputs('failed'));
  }
  let state = receiptState(receipt as Obj);
  if (!state) state = 'sending';
  if (state === 'failed' && hasFatal(root, sendRequest as Obj, receipt as Obj)) {
    fail('SEND_FAILED', 'Dispatch failed with SEND_FAILED.', buildOutputs('failed'));
  }
  return buildOutputs(state);
}

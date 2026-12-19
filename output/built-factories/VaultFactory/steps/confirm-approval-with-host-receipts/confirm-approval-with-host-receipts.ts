type Rec = Record<string, unknown>;
function fail(code: string, message: string): never {
  const err = new Error(message) as Error & { code: string };
  err.code = code;
  throw err;
}
function isRec(v: unknown): v is Rec {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function norm(v: string): string {
  let out = '';
  const s = v.toLowerCase();
  for (let i = 0; i < s.length; i++) {
    const c = s.charAt(i);
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out += c;
  }
  return out;
}
function str(v: unknown): string | undefined {
  if (typeof v === 'string') {
    const t = v.trim();
    return t.length > 0 ? t : undefined;
  }
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (isRec(v)) {
    const keys = ['correlationId', 'correlationID', 'correlation_id', 'value', 'id', 'requestId', 'request_id', 'code'];
    for (const k of keys) {
      const s = str(v[k]);
      if (s !== undefined) return s;
    }
  }
  return undefined;
}
function rawStr(v: unknown): string | undefined {
  if (typeof v === 'string') {
    const t = v.trim();
    return t.length > 0 ? t : undefined;
  }
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return undefined;
}
function pick(o: Rec, keys: string[]): string | undefined {
  for (const k of keys) {
    const s = str(o[k]);
    if (s !== undefined) return s;
  }
  return undefined;
}
function scanSecretValues(v: unknown, seen: Set<unknown>, depth: number): void {
  if (depth > 15 || v === null || v === undefined) return;
  if (typeof v === 'string') {
    const t = v.trim();
    if (t.includes('-----BEGIN') && t.includes('PRIVATE KEY')) fail('SECRET_IN_REQUEST', 'secret material in request');
    let isSk = false;
    if (t.length >= 24 && t.startsWith('sk-')) {
      isSk = true;
      for (let i = 3; i < t.length; i++) {
        const c = t.charAt(i);
        const ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '-' || c === '_';
        if (!ok) { isSk = false; break; }
      }
    }
    if (isSk) fail('SECRET_IN_REQUEST', 'secret material in request');
    if (t.length === 20 && t.startsWith('AKIA')) {
      let isAk = true;
      for (let i = 4; i < t.length; i++) {
        const c = t.charAt(i);
        const ok = (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
        if (!ok) { isAk = false; break; }
      }
      if (isAk) fail('SECRET_IN_REQUEST', 'secret material in request');
    }
    return;
  }
  if (Array.isArray(v)) {
    if (seen.has(v)) return;
    seen.add(v);
    for (const item of v) scanSecretValues(item, seen, depth + 1);
    return;
  }
  if (isRec(v)) {
    if (seen.has(v)) return;
    seen.add(v);
    for (const k of Object.keys(v)) scanSecretValues(v[k], seen, depth + 1);
  }
}
function collect(v: unknown, depth: number, includeId: boolean, out: string[]): void {
  if (depth > 6 || v === null || v === undefined) return;
  if (typeof v === 'string' || typeof v === 'number') {
    const s = str(v);
    if (s !== undefined) out.push(s);
    return;
  }
  if (Array.isArray(v)) {
    for (const item of v) collect(item, depth + 1, includeId, out);
    return;
  }
  if (isRec(v)) {
    const strong = ['correlationId', 'correlationID', 'correlation_id', 'intentCorrelationId', 'approvalCorrelationId', 'approvalIntentCorrelationId', 'requestId', 'request_id', 'intentId', 'intent_id', 'approvalIntentId', 'approvalId', 'subjectId', 'targetId', 'forRequestId', 'referenceId', 'refId', 'externalId', 'correlation', 'requestRef'];
    for (const k of strong) {
      if (k in v) {
        const s = str(v[k]);
        if (s !== undefined) out.push(s);
      }
    }
    if (includeId) {
      const s = str(v.id);
      if (s !== undefined) out.push(s);
    }
    const nested = ['correlation', 'intent', 'approvalIntent', 'request', 'subject', 'target', 'reference', 'approval'];
    for (const k of nested) {
      if (k in v && isRec(v[k])) collect(v[k], depth + 1, true, out);
    }
  }
}
function contractNames(v: unknown): string[] {
  const out: string[] = [];
  if (Array.isArray(v)) {
    for (const item of v) {
      if (isRec(item)) {
        const s = str(item.contract) ?? str(item.contractId) ?? str(item.name) ?? str(item.factoryContract) ?? str(item.id);
        if (s !== undefined) out.push(s);
      } else {
        const s = str(item);
        if (s !== undefined) out.push(s);
      }
    }
  } else {
    const s = str(v);
    if (s !== undefined) out.push(s);
  }
  return out;
}
function isMissingReceipt(v: unknown): boolean {
  if (v === undefined || v === null) return true;
  if (typeof v === 'string') return v.trim().length === 0;
  if (Array.isArray(v)) return v.length === 0;
  if (isRec(v)) return Object.keys(v).length === 0;
  return false;
}
function checkReceipt(v: unknown): void {
  if (!isRec(v)) return;
  const bad = ['rejected', 'failed', 'failure', 'denied', 'error', 'invalid', 'notreceived', 'missing', 'refused'];
  const keys = ['status', 'state', 'result', 'outcome'];
  for (const k of keys) {
    const s = rawStr(v[k]);
    if (s !== undefined && bad.includes(norm(s))) fail('MISSING_HOST_RECEIPT', 'host receipt not confirmed');
  }
  if (v.accepted === false || v.received === false) fail('MISSING_HOST_RECEIPT', 'host receipt not confirmed');
}
export async function executeConfirmApprovalWithHostReceipts(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRec(input)) fail('MISSING_CORRELATION_ID', 'missing correlation id');
  const corr = str(input.correlationId ?? input.correlationID ?? input.correlation_id ?? input.correlation);
  if (corr === undefined) fail('MISSING_CORRELATION_ID', 'missing correlation id');
  scanSecretValues(input, new Set<unknown>(), 0);
  const intentRaw = input.approvalIntent ?? input.intent ?? input.approval_intent;
  let intent: Rec;
  if (isRec(intentRaw)) {
    intent = intentRaw;
  } else if (typeof intentRaw === 'string' && str(intentRaw) !== undefined) {
    const s = str(intentRaw) as string;
    intent = { id: s, requestId: s, correlationId: corr };
  } else {
    fail('APPROVAL_NOT_SELECTED', 'approval intent missing or not selected');
  }
  const badStatus = ['notselected', 'unselected', 'deselected', 'rejected', 'declined', 'denied', 'dismissed', 'cancelled', 'canceled', 'withdrawn', 'expired', 'notapproved', 'unapproved'];
  const statusKeys = ['status', 'state', 'approvalStatus', 'selectionStatus', 'reviewStatus'];
  for (const k of statusKeys) {
    const s = rawStr(intent[k]);
    if (s !== undefined && badStatus.includes(norm(s))) fail('APPROVAL_NOT_SELECTED', 'approval not selected');
  }
  const flagKeys = ['selected', 'isSelected', 'approvalSelected', 'chosen', 'isChosen', 'selectedForApproval'];
  for (const k of flagKeys) {
    if (intent[k] === false) fail('APPROVAL_NOT_SELECTED', 'approval not selected');
    const s = rawStr(intent[k]);
    if (s !== undefined && (norm(s) === 'false' || norm(s) === 'no')) fail('APPROVAL_NOT_SELECTED', 'approval not selected');
  }
  if (isRec(intent.selection)) {
    if (intent.selection.selected === false) fail('APPROVAL_NOT_SELECTED', 'approval not selected');
    const s = rawStr(intent.selection.status) ?? rawStr(intent.selection.state);
    if (s !== undefined && badStatus.includes(norm(s))) fail('APPROVAL_NOT_SELECTED', 'approval not selected');
  }
  const fc = pick(intent, ['factoryContract', 'primaryFactoryContract', 'vaultFactoryContract']);
  if (fc !== undefined && !norm(fc).includes('vault')) fail('UNAUTHORIZED_SCOPE', 'unauthorized factory scope');
  const sfc = pick(intent, ['secondaryFactoryContract', 'secureBrowserFactoryContract', 'secondFactoryContract']);
  if (sfc !== undefined && !norm(sfc).includes('securebrowser')) fail('UNAUTHORIZED_SCOPE', 'unauthorized factory scope');
  const contractsRaw = intent.contracts ?? intent.factoryContracts ?? intent.allowedContracts ?? intent.contractList;
  const names = contractNames(contractsRaw);
  if (Array.isArray(contractsRaw) && names.length > 0) {
    const joined = names.map((x) => norm(x)).join(' ');
    if (!joined.includes('vault') || !joined.includes('securebrowser')) fail('UNAUTHORIZED_SCOPE', 'unauthorized factory scope');
  }
  const vaultRaw = input.vaultHostReceipt ?? input.vaultReceipt ?? input.vault_host_receipt;
  const secureRaw = input.secureBrowserHostReceipt ?? input.secureBrowserReceipt ?? input.secure_browser_host_receipt ?? input.secureHostReceipt;
  if (isMissingReceipt(vaultRaw)) fail('MISSING_HOST_RECEIPT', 'vault host receipt missing');
  if (isMissingReceipt(secureRaw)) fail('MISSING_HOST_RECEIPT', 'secure browser host receipt missing');
  checkReceipt(vaultRaw);
  checkReceipt(secureRaw);
  const intentCorr = pick(intent, ['correlationId', 'correlationID', 'correlation_id', 'intentCorrelationId', 'approvalCorrelationId', 'approvalIntentCorrelationId', 'correlation']);
  const intentReq = pick(intent, ['requestId', 'request_id', 'intentId', 'intent_id', 'approvalIntentId', 'approvalId', 'id']);
  const accepted = new Set<string>();
  accepted.add(corr);
  if (intentCorr !== undefined) accepted.add(intentCorr);
  if (intentReq !== undefined) accepted.add(intentReq);
  const intentCand: string[] = [];
  collect(intent, 0, true, intentCand);
  for (const c of intentCand) accepted.add(c);
  const receipts: unknown[] = [vaultRaw, secureRaw];
  for (const r of receipts) {
    const cand: string[] = [];
    collect(r, 0, false, cand);
    if (cand.length > 0 && !cand.some((c) => accepted.has(c))) fail('CORRELATION_MISMATCH', 'host receipt correlation mismatch');
  }
  const redacted = pick(intent, ['redactedLabel', 'redacted_label']);
  const label = pick(intent, ['label', 'title', 'name', 'subject']) ?? redacted;
  const reqId = intentReq ?? intentCorr ?? corr;
  const outContracts = names.length > 0 ? names : ['VaultServerFactory', 'SecureBrowserServerFactory'];
  const approvalToOpen: Rec = {
    type: 'approval-to-open',
    kind: 'approval-to-open',
    service: 'service.vaultfactory-confirm-approval-with-host-receipts',
    operation: 'ConfirmApprovalWithHostReceipts',
    action: 'confirm-approval-with-host-receipts',
    intentType: 'ConfirmApprovalWithHostReceipts',
    status: 'ready-to-open',
    state: 'ready-to-open',
    selected: true,
    approved: true,
    canOpen: true,
    correlationId: corr,
    requestId: reqId,
    id: reqId,
    intentId: reqId,
    approvalIntentId: reqId,
    approvalId: reqId,
    label: label ?? redacted ?? reqId,
    redactedLabel: redacted ?? label ?? reqId,
    contracts: outContracts,
    factoryContract: fc ?? 'VaultServerFactory',
    secondaryFactoryContract: sfc ?? 'SecureBrowserServerFactory',
    vaultHostReceipt: vaultRaw,
    secureBrowserHostReceipt: secureRaw,
    hostReceipts: { vaultHostReceipt: vaultRaw, secureBrowserHostReceipt: secureRaw },
    bothHostReceiptsMatched: true,
    correlationMatched: true
  };
  return { approvalToOpen };
}

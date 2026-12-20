const CORRELATION_KEYS: string[] = ['correlationId', 'correlationID', 'correlation_id', 'corrId'];
const ASSET_KEYS: string[] = ['assetId', 'assetID', 'asset_id', 'scopedToAssetId', 'asset'];
const STATUS_KEYS: string[] = ['status', 'state', 'outcome', 'verdict', 'decision', 'access', 'resultStatus'];
const DENIED_VALUES: Set<string> = new Set(['denied', 'deny', 'forbidden', 'rejected', 'blocked', 'unauthorized', 'not-allowed', 'not_allowed', 'refused', 'disallowed']);
const NOT_FOUND_VALUES: Set<string> = new Set(['not-found', 'not_found', 'notfound', 'missing', 'unavailable', 'unknown-asset', 'no-such-asset']);
const ALLOWED_ACCESS: Set<string> = new Set(['public-release-download', 'public', 'public-download', 'release-download', 'download']);
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function asObject(value: unknown): Record<string, unknown> | undefined {
  if (isRecord(value)) return value;
  if (typeof value === 'string' && value.length > 0) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (isRecord(parsed)) return parsed;
    } catch {
      return undefined;
    }
  }
  return undefined;
}
function firstString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return undefined;
}
function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}
function candidates(root: Record<string, unknown>): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [root];
  const keys: string[] = ['receipt', 'hostReceipt', 'data', 'result', 'payload'];
  for (const key of keys) {
    const nested = asObject(root[key]);
    if (nested) out.push(nested);
  }
  return out;
}
function scopeOf(obj: Record<string, unknown>): Record<string, unknown> | undefined {
  return asObject(obj['scope']);
}
function findCorrelation(list: Record<string, unknown>[]): string | undefined {
  for (const item of list) {
    const direct = firstString(item, CORRELATION_KEYS);
    if (direct) return direct;
    const scope = scopeOf(item);
    if (scope) {
      const scoped = firstString(scope, CORRELATION_KEYS);
      if (scoped) return scoped;
    }
  }
  return undefined;
}
function hasStatusValue(list: Record<string, unknown>[], values: Set<string>): boolean {
  for (const item of list) {
    for (const key of STATUS_KEYS) {
      const raw = item[key];
      if (typeof raw === 'string' && values.has(raw.trim().toLowerCase())) return true;
    }
  }
  return false;
}
function hasFalseFlag(list: Record<string, unknown>[], keys: string[]): boolean {
  for (const item of list) {
    for (const key of keys) {
      const raw = item[key];
      if (raw === false) return true;
      if (typeof raw === 'string' && raw.trim().toLowerCase() === 'false') return true;
    }
  }
  return false;
}
function collectStrings(list: Record<string, unknown>[], keys: string[]): string[] {
  const out: string[] = [];
  const add = (value: unknown): void => {
    if (typeof value === 'string' && value.length > 0) out.push(value);
    if (Array.isArray(value)) {
      for (const entry of value) {
        if (typeof entry === 'string' && entry.length > 0) out.push(entry);
      }
    }
  };
  for (const item of list) {
    for (const key of keys) add(item[key]);
    const scope = scopeOf(item);
    if (scope) {
      for (const key of keys) add(scope[key]);
    }
  }
  return out;
}
function isSensitiveKey(key: string): boolean {
  const lowered = key.toLowerCase();
  if (lowered === 'hostreceipt' || lowered === 'host_receipt') return true;
  const parts: string[] = ['secret', 'token', 'password', 'passwd', 'authorization', 'apikey', 'api_key', 'private_key', 'privatekey', 'credential', 'cookie'];
  for (const part of parts) {
    if (lowered.includes(part)) return true;
  }
  return false;
}
function sanitize(value: unknown): unknown {
  if (Array.isArray(value)) {
    const outArray: unknown[] = [];
    for (const entry of value) outArray.push(sanitize(entry));
    return outArray;
  }
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      if (!isSensitiveKey(key)) out[key] = sanitize(value[key]);
    }
    return out;
  }
  return value;
}
export async function executeVerifyHostReceiptAndReturnApp(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) return fail('NOT_FOUND', 'Download intent not found.');
  const intent = asObject(input['downloadIntent']);
  if (!intent) return fail('NOT_FOUND', 'Download intent not found.');
  const intentList = candidates(intent);
  if (hasStatusValue(intentList, NOT_FOUND_VALUES)) return fail('NOT_FOUND', 'Download asset not found.');
  if (hasStatusValue(intentList, DENIED_VALUES)) return fail('FORBIDDEN', 'Download is not allowed.');
  if (hasFalseFlag(intentList, ['allowed', 'permitted', 'authorized', 'accessGranted'])) return fail('FORBIDDEN', 'Download is not allowed.');
  const intentScope = scopeOf(intent);
  const topCorrelation = firstString(intent, CORRELATION_KEYS);
  const scopeCorrelation = intentScope ? firstString(intentScope, CORRELATION_KEYS) : undefined;
  if (topCorrelation && scopeCorrelation && topCorrelation !== scopeCorrelation) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Download intent correlation scope is inconsistent.');
  const correlationId = topCorrelation ?? scopeCorrelation;
  if (!correlationId) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Download intent correlation is missing.');
  const assetId = firstString(intent, ASSET_KEYS) ?? (intentScope ? firstString(intentScope, ASSET_KEYS) : undefined);
  const scopedAsset = intentScope ? firstString(intentScope, ASSET_KEYS) : undefined;
  const directAsset = firstString(intent, ['assetId', 'assetID', 'asset_id']);
  if (directAsset && scopedAsset && directAsset !== scopedAsset) return fail('FORBIDDEN', 'Download intent is out of scope for this asset.');
  if (directAsset) {
    const scopedTo = firstString(intent, ['scopedToAssetId']);
    if (scopedTo && scopedTo !== directAsset) return fail('FORBIDDEN', 'Download intent is out of scope for this asset.');
  }
  const fileName = firstString(intent, ['fileName', 'filename', 'file_name', 'name']);
  if (!assetId && !fileName) return fail('NOT_FOUND', 'Download asset not found.');
  const methodValue = firstString(intent, ['method']) ?? (intentScope ? firstString(intentScope, ['method']) : undefined);
  const scopeMethod = intentScope ? firstString(intentScope, ['method']) : undefined;
  const topMethod = firstString(intent, ['method']);
  if (topMethod && scopeMethod && topMethod.toUpperCase() !== scopeMethod.toUpperCase()) return fail('FORBIDDEN', 'Download intent method scope is inconsistent.');
  const method = methodValue ? methodValue.toUpperCase() : 'GET';
  if (method !== 'GET') return fail('FORBIDDEN', 'Download method is not allowed.');
  const accessValue = firstString(intent, ['access']);
  if (accessValue && !ALLOWED_ACCESS.has(accessValue.trim().toLowerCase())) return fail('FORBIDDEN', 'Download access is not allowed.');
  const receipt = asObject(input['hostReceipt']);
  if (!receipt) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Trusted host receipt is missing.');
  const receiptList = candidates(receipt);
  if (hasStatusValue(receiptList, NOT_FOUND_VALUES)) return fail('NOT_FOUND', 'Download asset not found.');
  if (hasStatusValue(receiptList, DENIED_VALUES)) return fail('FORBIDDEN', 'Host receipt was denied.');
  if (hasFalseFlag(receiptList, ['allowed', 'permitted', 'authorized', 'accessGranted', 'trusted', 'verified', 'ok'])) return fail('FORBIDDEN', 'Host receipt was denied.');
  const receiptCorrelation = findCorrelation(receiptList);
  if (!receiptCorrelation) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt correlation is missing.');
  if (receiptCorrelation !== correlationId) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt does not match the download intent.');
  const receiptAssets = collectStrings(receiptList, ASSET_KEYS);
  if (assetId && receiptAssets.length > 0 && !receiptAssets.includes(assetId)) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt asset does not match the download intent.');
  const receiptMethods = collectStrings(receiptList, ['method']);
  if (receiptMethods.length > 0) {
    let methodMatches = false;
    for (const entry of receiptMethods) {
      if (entry.toUpperCase() === method) methodMatches = true;
    }
    if (!methodMatches) return fail('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'Host receipt method does not match the download intent.');
  }
  const cleaned = sanitize(intent);
  const cleanIntent: Record<string, unknown> = isRecord(cleaned) ? cleaned : {};
  const cleanScopeRaw = cleanIntent['scope'];
  const cleanScope: Record<string, unknown> = isRecord(cleanScopeRaw) ? cleanScopeRaw : {};
  let finalAsset = assetId ?? fileName ?? '';
  if (!assetId && receiptAssets.length > 0) finalAsset = receiptAssets[0];
  const finalFileName = fileName ?? finalAsset;
  const pathValue = firstString(intent, ['path']) ?? '/downloads/' + finalAsset;
  const app: Record<string, unknown> = {
    ...cleanIntent,
    assetId: finalAsset,
    fileName: finalFileName,
    name: finalFileName,
    path: pathValue,
    url: pathValue,
    route: firstString(intent, ['route']) ?? '/downloads/[asset]',
    method: method,
    correlationId: correlationId,
    access: accessValue ?? 'public-release-download',
    releaseChannel: firstString(intent, ['releaseChannel']) ?? 'public',
    scope: { ...cleanScope, assetId: finalAsset, method: method, correlationId: correlationId },
  };
  return { app: app };
}

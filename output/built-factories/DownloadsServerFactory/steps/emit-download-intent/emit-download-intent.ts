function makeError(code: string, message: string): Error {
const err = new Error(message) as Error & { code: string };
err.code = code;
return err;
}
function asRecord(value: unknown): Record<string, unknown> | null {
return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
function asText(value: unknown): string | null {
return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}
export async function executeEmitDownloadIntent(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const root = asRecord(input) ?? {};
const resolvedAsset = asRecord(root.resolvedAsset);
if (!resolvedAsset) throw makeError('NOT_FOUND', 'resolvedAsset is required to emit a download intent');
const fileName = asText(resolvedAsset.fileName) ?? asText(resolvedAsset.name);
let assetId = asText(resolvedAsset.assetId);
if (!assetId && fileName) { const dot = fileName.lastIndexOf('.'); assetId = dot > 0 ? fileName.slice(0, dot) : fileName; }
if (!assetId) throw makeError('NOT_FOUND', 'resolvedAsset asset identifier is required to emit a download intent');
const topCorrelationId = asText(root.correlationId);
const assetCorrelationId = asText(resolvedAsset.correlationId);
const correlationId = topCorrelationId ?? assetCorrelationId;
if (!correlationId) throw makeError('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'correlationId is required to emit a download intent');
if (topCorrelationId && assetCorrelationId && topCorrelationId !== assetCorrelationId) throw makeError('MISSING_OR_MISMATCHED_HOST_RECEIPT', 'correlationId does not match resolvedAsset correlationId');
const method = (asText(resolvedAsset.method) ?? 'GET').toUpperCase();
if (method !== 'GET' && method !== 'HEAD') throw makeError('FORBIDDEN', 'Only GET or HEAD download intents are in scope');
const access = asText(resolvedAsset.access);
if (access && access !== 'public-release-download') throw makeError('FORBIDDEN', 'Asset access is not in scope for a public download intent');
const releaseChannel = asText(resolvedAsset.releaseChannel);
if (releaseChannel && releaseChannel !== 'public') throw makeError('FORBIDDEN', 'Asset release channel is not in scope for a public download intent');
const downloadIntent: Record<string, unknown> = { kind: 'download-intent', type: 'EmitDownloadIntent', method, route: '/downloads/[asset]', path: `/downloads/${encodeURIComponent(assetId)}`, assetId, correlationId, scopedToAssetId: assetId };
if (fileName) downloadIntent.fileName = fileName;
const name = asText(resolvedAsset.name);
if (name) downloadIntent.name = name;
if (access) downloadIntent.access = access;
if (releaseChannel) downloadIntent.releaseChannel = releaseChannel;
downloadIntent.scope = { assetId, method, correlationId };
return { downloadIntent };
}

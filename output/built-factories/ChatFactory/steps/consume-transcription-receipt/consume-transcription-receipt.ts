function isRecord(v: unknown): v is Record<string, unknown> { return typeof v === 'object' && v !== null && !Array.isArray(v); }
function nonEmptyString(v: unknown): string | undefined { return typeof v === 'string' && v.trim().length > 0 ? v : undefined; }
function fail(code: string, message: string): never { const err = new Error(message) as Error & { code: string }; err.code = code; throw err; }
function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined { for (const k of keys) { const s = nonEmptyString(obj[k]); if (s !== undefined) return s; } return undefined; }
function contextValue(obj: Record<string, unknown>): string | undefined { const direct = pickString(obj, ['agentOrTask', 'agent-or-task', 'agent', 'task']); if (direct !== undefined) return direct; const ctx = obj.context; if (isRecord(ctx)) { const n = contextValue(ctx); if (n !== undefined) return n; } const meta = obj.metadata; if (isRecord(meta)) return contextValue(meta); return undefined; }
function sourceIdValue(obj: Record<string, unknown>, allowIdFallback: boolean): string | undefined { const direct = pickString(obj, ['sourceId', 'source-id', 'messageId', 'message-id', 'unsentId', 'unsent-id']); if (direct !== undefined) return direct; const src = obj.source; if (isRecord(src)) { const n = pickString(src, ['sourceId', 'source-id', 'messageId', 'message-id', 'unsentId', 'unsent-id', 'id']); if (n !== undefined) return n; } const ctx = obj.context; if (isRecord(ctx)) { const n2 = sourceIdValue(ctx, false); if (n2 !== undefined) return n2; } if (allowIdFallback) { const id = nonEmptyString(obj.id); if (id !== undefined) { const idx = id.lastIndexOf(':'); return idx >= 0 && idx < id.length - 1 ? id.slice(idx + 1) : id; } } return undefined; }
function extractTranscribed(receipt: unknown): string | undefined { if (typeof receipt === 'string') return nonEmptyString(receipt); if (!isRecord(receipt)) return undefined; const keys = ['transcribedText', 'transcribed-text', 'transcript', 'transcribed', 'spokenText', 'speechText', 'transcription', 'words', 'text', 'resultText', 'result-text', 'outputText', 'output-text', 'content', 'result', 'output', 'payload', 'data']; for (const k of keys) { const candidate = receipt[k]; const s = nonEmptyString(candidate); if (s !== undefined) return s; if (isRecord(candidate)) { const n = extractTranscribed(candidate); if (n !== undefined) return n; } } return undefined; }
export async function executeConsumeTranscriptionReceipt(input: Record<string, unknown>): Promise<Record<string, unknown>> {
const requestRaw: unknown = input ? input['speech-transcription-request'] : undefined;
if (!isRecord(requestRaw) || Object.keys(requestRaw).length === 0) { fail('MISSING_SPEECH_TRANSCRIPTION_REQUEST', 'speech-transcription-request is required'); }
const request = requestRaw as Record<string, unknown>;
const receiptRaw: unknown = input ? input['transcription-receipt'] : undefined;
if (receiptRaw === undefined || receiptRaw === null || (isRecord(receiptRaw) && Object.keys(receiptRaw).length === 0)) { fail('MISSING_TRANSCRIPTION_RECEIPT', 'transcription-receipt is required'); }
const receipt: Record<string, unknown> | undefined = isRecord(receiptRaw) ? receiptRaw : undefined;
const reqContext = contextValue(request);
const recContext = receipt !== undefined ? contextValue(receipt) : undefined;
if (reqContext !== undefined && recContext !== undefined && reqContext.trim() !== recContext.trim()) { fail('CROSS_CONTEXT_RELAY', 'transcription-receipt belongs to a different context'); }
const reqSourceId = sourceIdValue(request, true);
const recSourceId = receipt !== undefined ? sourceIdValue(receipt, false) : undefined;
if (reqSourceId !== undefined && recSourceId !== undefined && reqSourceId.trim() !== recSourceId.trim()) { fail('CROSS_CONTEXT_RELAY', 'transcription-receipt belongs to a different message'); }
const transcribed = extractTranscribed(receiptRaw);
if (transcribed === undefined) { fail('MISSING_TRANSCRIPTION_RECEIPT', 'transcription-receipt has no transcribed text'); }
const sourceText = nonEmptyString(request.text) ?? '';
const agentOrTask = reqContext ?? recContext;
const status = nonEmptyString(request.status) ?? 'unsent';
const transcribedText: Record<string, unknown> = { type: 'transcribed-text', id: reqSourceId !== undefined ? 'transcribed-text:' + reqSourceId : 'transcribed-text', source: nonEmptyString(request.source) ?? 'unsent-text', text: transcribed, transcribedText: transcribed, sourceText: sourceText, status: status };
if (reqSourceId !== undefined) transcribedText.sourceId = reqSourceId;
if (agentOrTask !== undefined) { transcribedText.agentOrTask = agentOrTask; transcribedText['agent-or-task'] = agentOrTask; }
return { 'transcribed-text': transcribedText };
}
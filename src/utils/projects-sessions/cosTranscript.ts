// @harness-uid u_vkhux6usgv
import type { CosTranscriptEntry } from './cosTranscript.types';
import { sanitizeTrackerText } from './sanitizeTrackerText';

export const cosTranscriptLimit = 160;
export const cosTranscriptTextLimit = 3000;
export const cosSessionIdPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

const hubPrompt =
	/^Message from Daniel via Hub \(([0-9a-z]{10}-[0-9a-f]{8})\): (.+?)(?: -- Reply to Daniel in the Hub with: tracker reply \1 "<your reply>")?$/s;
const pastedPrompt = /^<pasted_content(?: id="[^"]+")?>\s*(.*?)\s*<\/pasted_content>$/s;
const systemPrompt =
	/^(?:Tracker (?:watchdog alerts for Chief of Staff|digest \(automated|answer delivery|reminder for Chief of Staff)|(?:Chief of Staff|CoS)[ -]+tick\b|\[?(?:automated|scheduled)[ -]+(?:CoS[ -]+)?tick\b|NEW FLAG TRIAGE \(automated)/i;
const credential =
	/\b(?:ya29\.[\w-]{16,}|(?:sk|rk|pk)_(?:live|test)_[\w-]{8,}|[A-Za-z0-9_+/=-]{40,})\b/g;

export function sanitizeCosTranscriptText(text: string): string {
	const cleaned = text
		.replace(/[^\S\n]*\r\n/g, '\n')
		.replace(/[\p{Cc}\p{Cf}]/gu, (char) => (char === '\n' || char === '\t' ? char : ''));
	return sanitizeTrackerText(cleaned)
		.replace(credential, '[redacted]')
		.trim()
		.slice(0, cosTranscriptTextLimit);
}

/** Accept only the conversation blocks of the selected Claude session. */
export function cosTranscript(line: string, session: string): CosTranscriptEntry | undefined {
	try {
		const row = JSON.parse(line);
		if (
			row.sessionId !== session ||
			!cosSessionIdPattern.test(row.uuid ?? '') ||
			row.isSidechain ||
			row.isMeta ||
			row.isCompactSummary ||
			!Number.isFinite(Date.parse(row.timestamp))
		)
			return undefined;
		const role = row.type;
		if ((role !== 'user' && role !== 'assistant') || row.message?.role !== role) return undefined;
		const content = textBlocks(row.message.content);
		const raw = role === 'user' ? (pastedPrompt.exec(content)?.[1] ?? content) : content;
		if (!raw || (role === 'user' && /^\s*<(?:local-command-|command-|system-reminder)/.test(raw)))
			return undefined;
		const hub = role === 'user' ? hubPrompt.exec(raw) : null;
		const text = sanitizeCosTranscriptText(hub?.[2] ?? raw);
		if (!text) return undefined;
		return {
			id: row.uuid,
			at: new Date(row.timestamp).toISOString(),
			kind: role === 'assistant' ? 'assistant' : systemPrompt.test(raw) ? 'system' : 'daniel',
			text,
			...(hub && { messageId: hub[1] })
		};
	} catch {
		return undefined;
	}
}

function textBlocks(content: unknown): string {
	if (typeof content === 'string') return content;
	if (!Array.isArray(content) || content.some((block) => block?.type === 'tool_result')) return '';
	return content
		.filter((block) => block?.type === 'text' && typeof block.text === 'string')
		.map((block) => block.text)
		.join('\n\n');
}

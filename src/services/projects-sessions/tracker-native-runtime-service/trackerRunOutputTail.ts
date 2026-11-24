// @harness-uid u_bl6xl2h4a3
import type { TerminalState, TrackerRunOutputTail } from './trackerRunOutputTail.types';

export type { TrackerRunOutputTail } from './trackerRunOutputTail.types';

export const outputTailLimits = {
	maxBytes: 8192,
	maxLines: 40,
	maxLineChars: 400,
	staleAfterMs: 60_000
} as const;

const secrets: readonly RegExp[] = [
	/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
	/\bsk-[A-Za-z0-9_-]{16,}\b/g,
	/\bbearer\s+[^\s,;]+/gi,
	/\b(?:api[_ -]?key|token|secret|password)\s*[:=]\s*[^\s,;]+/gi
];

/**
 * Keep only the newest bounded, redacted lines of a managed run's output.
 * Full transcripts never leave the runner; callers receive this tail and its freshness.
 */
export function trackerRunOutputTail(
	raw: string,
	{ now, capturedAt }: { now: number; capturedAt: number }
): TrackerRunOutputTail {
	const bytes = Buffer.from(raw, 'utf8');
	const cutBytes = bytes.length > outputTailLimits.maxBytes;
	const window = cutBytes ? bytes.subarray(bytes.length - outputTailLimits.maxBytes) : bytes;
	const rows = stripTerminal(window.toString('utf8')).split(/\r?\n/);
	if (rows.at(-1) === '') rows.pop();
	const kept = rows.slice(-outputTailLimits.maxLines).map(redactLine);
	const redacted = kept.reduce((count, row) => count + row.count, 0);
	return {
		lines: kept.map((row) => clipLine(row.text)),
		truncated:
			cutBytes ||
			rows.length > kept.length ||
			kept.some((row) => row.text.length > outputTailLimits.maxLineChars),
		redacted,
		capturedAt,
		stale: now - capturedAt > outputTailLimits.staleAfterMs
	};
}

function clipLine(line: string): string {
	const limit = outputTailLimits.maxLineChars;
	return line.length > limit ? `${line.slice(0, limit)}…` : line;
}

function redactLine(line: string): { text: string; count: number } {
	let count = 0;
	const text = secrets.reduce(
		(current, pattern) =>
			current.replace(pattern, () => {
				count += 1;
				return '[redacted]';
			}),
		line
	);
	return { text, count };
}

/** Drop ANSI escape sequences and control bytes, keeping tabs and line breaks. */
function stripTerminal(text: string): string {
	let state: TerminalState = 'text';
	let kept = '';
	for (const char of text) {
		const step = terminalStep(state, char);
		state = step.state;
		if (step.keep) kept += char;
	}
	return kept;
}

function terminalStep(state: TerminalState, char: string): { state: TerminalState; keep: boolean } {
	const code = char.codePointAt(0) ?? 0;
	if (state === 'esc') return { state: char === '[' ? 'csi' : 'text', keep: false };
	if (state === 'csi') return { state: isCsiFinal(code) ? 'text' : 'csi', keep: false };
	if (code === 27) return { state: 'esc', keep: false };
	return { state: 'text', keep: isPrintable(code) };
}

function isCsiFinal(code: number): boolean {
	return code >= 0x40 && code <= 0x7e;
}

function isPrintable(code: number): boolean {
	return code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 127);
}

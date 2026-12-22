// @harness-uid u_dakcgp2ade
const escape = '\u001b';
export const paneControls = new RegExp(escape + '\\[[0-9;:]*m', 'g');
const faint = new RegExp('^' + escape + '\\[(?:2|2;[0-9;]+)m');
export const busyPane =
	/\b(?:esc to (?:interrupt|cancel)|ctrl\+c to interrupt|queued messages?|waiting for (?:approval|permission)|usage limit|out of credits|credit balance is too low)\b/i;
const footer = /^\s*(?:[\w.:-]+(?: [\w-]+)? · (?:~\/|\/)|\d+%\s+(?:context )?left\b)/;
export const codexWorking = /^\s*(?:[•◦·]\s*)?(?:Working|Thinking)\b.*\besc to interrupt\b/imu;
const codexPrompt = /^›(?:\s|$)/u;
const continuation = /^\s{2,}\S/u;

export function codexComposer(
	lines: readonly string[],
	cursor: number
): { row: number; draft: string } | undefined {
	if (!Number.isInteger(cursor) || cursor < 1 || cursor >= lines.length) return undefined;
	const plain = lines.map((line) => line.replace(paneControls, ''));
	const row = composerStart(plain, cursor);
	if (!codexPrompt.test(plain[row])) return undefined;
	const end = composerEnd(plain, row);
	if (!hasComposerFooter(plain, Math.max(cursor + 1, end))) return undefined;
	const filled = promptHasDraft(lines[row], plain[row]) || end > row + 1;
	return { row, draft: filled ? promptText(plain, row, end) : '' };
}

function composerStart(lines: readonly string[], cursor: number): number {
	let row = cursor;
	while (row > 0 && (!lines[row].trim() || continuation.test(lines[row]))) row--;
	return row;
}

function composerEnd(lines: readonly string[], row: number): number {
	let end = row + 1;
	while (continuation.test(lines[end] ?? '') && !footer.test(lines[end])) end++;
	return end;
}

function hasComposerFooter(lines: readonly string[], end: number): boolean {
	// Codex sets the composer off from its footer with a blank line, or since 0.179 with a rule.
	return (
		/^\s*─*\s*$/u.test(lines[end] ?? '') && lines.slice(end + 1).some((line) => footer.test(line))
	);
}

function promptText(lines: readonly string[], start: number, end: number): string {
	return [lines[start].replace(codexPrompt, ''), ...lines.slice(start + 1, end)].join('\n');
}

export function claudeComposer(lines: readonly string[], y: number): boolean {
	return (
		/^❯(?:\s|$)/u.test(lines[y] ?? '') &&
		/^─{8}/u.test(lines[y - 1] ?? '') &&
		/^─{8}/u.test(lines[y + 1] ?? '') &&
		/^\s*(?:[⏵⏸]+\s|\? for shortcuts\b)/u.test(lines[y + 2] ?? '')
	);
}

export function promptHasDraft(original: string, plain: string): boolean {
	const tail = original
		.replace(/^.*?[›❯]/u, '')
		.replaceAll(escape + '[0m', '')
		.trimStart();
	// A faint placeholder may look like text. A typed draft may sit at the same cursor.
	return plain.trim().length > 1 && !faint.test(tail);
}

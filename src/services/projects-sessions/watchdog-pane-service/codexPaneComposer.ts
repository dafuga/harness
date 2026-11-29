// @harness-uid u_dakcgp2ade
const escape = '\u001b';
export const paneControls = new RegExp(escape + '\\[[0-9;:]*m', 'g');
const faint = new RegExp('^' + escape + '\\[(?:2|2;[0-9;]+)m');
export const busyPane =
	/\b(?:esc to (?:interrupt|cancel)|ctrl\+c to interrupt|queued messages?|waiting for (?:approval|permission)|usage limit|out of credits|credit balance is too low)\b/i;
const footer = /^\s*(?:[\w.:-]+(?: [\w-]+)? · (?:~\/|\/)|\d+%\s+(?:context )?left\b)/;
const codexPrompt = /^›(?:\s|$)/u;
const continuation = /^\s{2,}\S/u;

export function codexComposer(
	lines: readonly string[],
	cursor: number
): { row: number; draft: string } | undefined {
	if (!Number.isInteger(cursor) || cursor < 1 || cursor >= lines.length) return undefined;
	const plain = lines.map((line) => line.replace(paneControls, ''));
	let row = cursor;
	while (row > 0 && continuation.test(plain[row])) row--;
	if (!codexPrompt.test(plain[row])) return undefined;
	let end = row + 1;
	while (continuation.test(plain[end] ?? '') && !footer.test(plain[end])) end++;
	if (
		cursor >= end ||
		plain[end]?.trim() ||
		!plain.slice(end + 1).some((line) => footer.test(line))
	)
		return undefined;
	const filled =
		promptHasDraft(lines[row], plain[row]) || (plain[row].trim() === '›' && end > row + 1);
	const draft = filled ? promptText(plain, row, end) : '';
	return { row, draft };
}

export function codexSubmittedPrompt(lines: readonly string[], cursor: number): string {
	const composer = codexComposer(lines, cursor);
	if (!composer || composer.draft) return '';
	const plain = lines.slice(0, composer.row).map((line) => line.replace(paneControls, ''));
	const row = plain.findLastIndex((line) => codexPrompt.test(line));
	if (row < 0) return '';
	let end = row + 1;
	while (end < plain.length && continuation.test(plain[end])) end++;
	return promptText(plain, row, end);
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

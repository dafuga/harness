// @harness-uid u_qre2doo7qd
import type { WritingField } from './dictation.types';

export function writeTranscript(
	field: WritingField,
	before: string,
	after: string,
	transcript: string
): string {
	if (!transcript) return field.value;
	const prefix = before && !/\s$/.test(before) && !/^\p{P}/u.test(transcript) ? ' ' : '';
	const suffix = after && !/^\s|^\p{P}/u.test(after) ? ' ' : '';
	const limit = field.maxLength < 0 ? Infinity : field.maxLength - before.length - after.length;
	const insertion = (prefix + transcript + suffix).slice(0, Math.max(0, limit));
	if (!insertion.trim()) return field.value;
	field.value = before + insertion + after;
	if (field.selectionStart !== null) {
		const caret = before.length + insertion.length;
		field.setSelectionRange(caret, caret);
	}
	field.dispatchEvent(new Event('input', { bubbles: true }));
	return field.value;
}

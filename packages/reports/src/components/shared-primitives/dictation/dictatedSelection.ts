// @harness-uid u_kzwvuutr7w
import type { SpeechField } from './dictation.types';

const speechInputEvents = new WeakSet<Event>();

export function isSpeechInputEvent(event: Event) {
	return speechInputEvents.has(event);
}

function formatInsertion(text: string, before: string, after: string, maxLength: number) {
	const left = /[\p{L}\p{N}]$/u.test(before) && /^[\p{L}\p{N}]/u.test(text) ? ' ' : '';
	const right = /^[\p{L}\p{N}]/u.test(after) && /[\p{L}\p{N}]$/u.test(text) ? ' ' : '';
	const limit = maxLength < 0 ? Infinity : maxLength - before.length - after.length;
	return (left + text + right).slice(0, Math.max(0, limit)).replace(/[\uD800-\uDBFF]$/u, '');
}

export function dictatedSelection(field: SpeechField) {
	const original = field.value;
	const start = field.selectionStart ?? original.length;
	const end = field.selectionEnd ?? original.length;
	const before = original.slice(0, start);
	const after = original.slice(end);
	let expected = original;
	return (text: string) => {
		if (!field.isConnected || field.matches(':disabled, [readonly]') || field.value !== expected)
			return false;
		const insertion = formatInsertion(text, before, after, field.maxLength);
		field.value = text ? before + insertion + after : original;
		expected = field.value;
		if (field.selectionStart !== null) {
			const caret = text ? before.length + insertion.length : end;
			field.setSelectionRange(caret, caret);
		}
		const input = new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text });
		speechInputEvents.add(input);
		field.dispatchEvent(input);
		return true;
	};
}

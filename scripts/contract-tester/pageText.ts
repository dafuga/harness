import type { TextCheckKind, TextCheckResult, TextRule } from './pageText.types';

/**
 * The one whitespace rule of both lanes. The text read from the page and the expected value lose
 * their whitespace at each edge the comparison pins to an edge of the text: both edges for `text`,
 * the start for `textStartsWith`, neither for `textContains`. Everything else is compared exactly.
 */
const RULES: Record<TextCheckKind, TextRule> = {
	text: {
		edge: (value) => value.trim(),
		holds: (text, wanted) => text === wanted,
		expected: 'expected'
	},
	textStartsWith: {
		edge: (value) => value.trimStart(),
		holds: (text, wanted) => text.startsWith(wanted),
		expected: 'expected it to start with'
	},
	textContains: {
		edge: (value) => value,
		holds: (text, wanted) => text.includes(wanted),
		expected: 'expected it to contain'
	}
};

export function isTextCheckKind(kind: string): kind is TextCheckKind {
	return Object.hasOwn(RULES, kind);
}

/**
 * Judges text read from a page against a check's expected value. A pass observes the expected value
 * as the row wrote it, so locked evidence still has to hold that very value.
 */
export function judgeText(kind: TextCheckKind, actual: string, expected: unknown): TextCheckResult {
	if (typeof expected !== 'string') {
		return { status: 'invalid', error: `${kind} check requires a string equals.` };
	}
	if (kind !== 'text' && expected.trim() === '') {
		const error = `${kind} check requires an expected value that is not only whitespace.`;
		return { status: 'invalid', error };
	}
	const rule = RULES[kind];
	const text = rule.edge(actual);
	if (rule.holds(text, rule.edge(expected))) return { status: 'pass', observed: expected };
	const error = `text was ${JSON.stringify(text)}, ${rule.expected} ${JSON.stringify(expected)}.`;
	return { status: 'fail', error };
}

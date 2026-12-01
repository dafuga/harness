/** `text` compares the whole text; the other two compare its start or any part of it. */
export type TextCheckKind = 'text' | 'textStartsWith' | 'textContains';

export type TextCheckResult =
	| { status: 'pass'; observed: string }
	| { status: 'fail'; error: string }
	| { status: 'invalid'; error: string };

export interface TextRule {
	/** Applied to the text read from the page and to the expected value alike. */
	edge(value: string): string;
	holds(text: string, wanted: string): boolean;
	/** How a failure names the expectation. */
	expected: string;
}

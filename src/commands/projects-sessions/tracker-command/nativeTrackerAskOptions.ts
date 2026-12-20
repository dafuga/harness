// @harness-uid u_r7qgepnoax
import type { NativeTrackerAskValues } from './nativeTrackerCli.types';
import { trackerAskOptionFromWord } from '../../../utils/projects-sessions/trackerAskOptions';
import { isTrackerCosMessage } from '../../../utils/projects-sessions/isTrackerPing';
import { isTrackerSpecReview } from '../../../utils/projects-sessions/isTrackerSpecReview';

/** The ask-choice words of one command line: `--option label=effect` (repeat), `--recommend N`. */
export function nativeTrackerAskBody(values: NativeTrackerAskValues): Record<string, unknown> {
	const confirm = values.confirm === undefined ? {} : { confirm: values.confirm };
	const words = values.option;
	if (words === undefined) {
		if (values.recommend !== undefined) throw new TypeError('--recommend needs --option');
		return confirm;
	}
	if (!Array.isArray(words) || words.length < 2 || words.length > 4)
		throw new TypeError('give 2 to 4 --option "label=what happens" words');
	const recommend = recommendedNumber(values.recommend, words.length);
	const options = words.map((word, index) => ({
		...trackerAskOptionFromWord(String(word)),
		...(recommend === index + 1 ? { recommended: true } : {})
	}));
	return { options, ...confirm };
}

/** The recommendation is the option's 1-based number or its letter (A is the first). */
function recommendedNumber(value: unknown, count: number): number | undefined {
	if (value === undefined) return undefined;
	const word = String(value).trim().toUpperCase();
	const number = /^[A-D]$/.test(word) ? word.charCodeAt(0) - 64 : Number(word);
	if (!Number.isInteger(number) || number < 1 || number > count)
		throw new TypeError(`--recommend must be 1 to ${count} (or its letter)`);
	return number;
}

/** The body of `tracker flag`: the question plus any choices. */
export function nativeTrackerFlagBody(
	text: string,
	values: NativeTrackerAskValues
): Record<string, unknown> {
	const question = text.length ? text : values.question;
	const body = nativeTrackerAskBody(values);
	const message = String(question ?? '');
	if (!isTrackerCosMessage(message)) {
		requirePlainLanguageAsk(message);
		requireStructuredAsk(values);
		requireSpec(message, values);
	}
	return {
		question,
		force: values.force,
		...(values.new !== undefined && { new: values.new }),
		...body
	};
}

/** Refusals use the existing Chief of Staff inbox before a flag can reach Daniel. */
function requirePlainLanguageAsk(question: string): void {
	const toolQuestion =
		/\b(?:which|what) (?:tracker |cli )?command (?:should|do|can|would)\b|\bhow (?:do|should|can) (?:i|we) use (?:the )?(?:tracker|cli)\b/i;
	const jargon =
		/\b(?:move-on|launched run|next[- ]step record|needs_daniel|session_run|auto_token|tracker (?:flag|unflag|ignore|unignore|block|unblock|park|done|launch|note))\b|\brun\s+#\d+\b/i;
	const term = jargon.exec(question)?.[0];
	if (term)
		throw new TypeError(
			`use plain English for Daniel's decision. Replace "${term}" and say what you want to do and why in one sentence.`
		);
	if (toolQuestion.test(question))
		throw new TypeError('send tool or process questions to Chief of Staff with tracker alert.');
}

/** A flag is a question Daniel answers by tapping, so it must carry choices and a recommendation. */
function requireStructuredAsk(values: NativeTrackerAskValues): void {
	if (values.option !== undefined && values.recommend !== undefined) return;
	throw new TypeError(
		'tracker flag needs choices: --option "label=what happens" (2 to 4 times) and --recommend N. ' +
			'"Other" is added for you. For a dependency or other blocker with no decision, use tracker block. ' +
			'Scripts and monitors use tracker alert <id> "<message>".'
	);
}

/** A spec review is only answerable when the spec is attached for "View spec". */
function requireSpec(question: string, values: NativeTrackerAskValues): void {
	if (values.spec !== undefined || values.doc !== undefined) return;
	if (values['not-spec-review']) return;
	const labels = Array.isArray(values.option) ? values.option.map(String) : [];
	if (!isTrackerSpecReview(question, labels)) return;
	throw new TypeError(
		'a spec review must attach the spec: --spec owner/repo#PR:path/to/spec.md (or --doc file.md). ' +
			'If this is not a spec review, add --not-spec-review.'
	);
}

/** The body of `tracker answer`: free text, or a tapped option with its confirm step. */
export function nativeTrackerAnswerBody(answer: string, values: NativeTrackerAskValues) {
	return {
		answer: answer.length ? answer : undefined,
		option: values.option,
		confirmed: values.confirmed,
		done: values.done,
		keep_blocked: values['keep-blocked'],
		by: values.by
	};
}

const text = { type: 'string' } as const;
const flag = { type: 'boolean' } as const;
export const nativeTrackerBlockOptions = {
	force: flag,
	'needs-daniel': flag,
	note: text,
	on: text,
	approval: flag,
	owner: text,
	recheck: text
} as const;

/** A block never asks Daniel, so the legacy `--no-needs-daniel` is already the behaviour. */
export function nativeTrackerBlockBody(reason: string, values: NativeTrackerAskValues) {
	if (values['needs-daniel'] === true)
		throw new TypeError(
			'tracker block never asks Daniel; use tracker flag <id> "<question>" with --option and --recommend'
		);
	return {
		reason,
		force: values.force,
		...(values.note !== undefined && { note: values.note }),
		...(values.on !== undefined && { on: values.on }),
		...(values.approval !== undefined && { approval: values.approval }),
		...(values.owner !== undefined && { owner: values.owner }),
		...(values.recheck !== undefined && { recheck: values.recheck })
	};
}

const textVerbs = new Set(['note', 'progress', 'alert']);

export function nativeTrackerActionBody(
	command: string,
	words: string[],
	values: NativeTrackerAskValues
) {
	const text = words.join(' ');
	if (textVerbs.has(command)) return command === 'alert' ? { text, peer: values.peer } : { text };
	const handlers: Record<string, () => Record<string, unknown>> = {
		reject: () => ({ reason: text }),
		flag: () => nativeTrackerFlagBody(text, values),
		release: () => nativeTrackerFlagBody(text, values),
		block: () => nativeTrackerBlockBody(text, values),
		answer: () => nativeTrackerAnswerBody(text, values),
		resolve: () => nativeTrackerAnswerBody(text, values),
		done: () => ({
			note: values.note,
			failed: values.failed,
			occurrence: values.occurrence,
			next_step: values['next-step'],
			force: values.force
		}),
		unblock: () => ({ note: values.note })
	};
	return handlers[command]?.();
}

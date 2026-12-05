// @harness-uid u_kw7hf3onif
import type { BuildPart, PublishedPlan } from './buildTask.types';
import { hasPageExample } from './change-check/exampleCompat';

/** How much of what the tester measured on the part as it is a brief repeats. */
const toldLimit = 1200;

/** Pure: the first lines of a task that extends a shared layout part for one more page. */
export const extendIntro = (plan: PublishedPlan, part: BuildPart) =>
	`Extend the existing shared ${part.kind} ${part.component} ("${part.name}") so it also draws the approved ${plan.name} design.\nEdit this file in place: ${part.target}. Other pages use it as it is: keep everything it draws for them.`;

/**
 * Pure: where a shared layout part keeps the example of each page that reuses it. The tester
 * renders the part for a page with that page's entry of `examples`; the default `example` is
 * the first page's, so a later page never writes its own content or size there.
 */
export const pageExampleRule = (part: BuildPart) =>
	`Page example: the shared tester renders this part for this page with examples.${part.extended}. In the <script module> of ${part.target}, add the entry ${part.extended} to \`export const examples\` (write \`export const examples = { ${part.extended}: { ... } };\` when the file exports none): the props that reproduce this page's design crop. Pass a prop that is no plain data, such as a snippet, the way the entries that are there do. Leave \`export const example\` and every other entry of \`examples\` exactly as they are: the pages built before are judged with them, and the task's check refuses a change to any of them. The tester then replaces every text and number of this page's example with a marker and renders again: every marker must be visible and no row may remain, so nothing a row shows may be fixed content.`;

/**
 * Pure: what a part that composes a shared part is told beside its props, when that part has an
 * example of this page: the page passes those props, or it would draw another page's variant.
 */
export const pageProps = (page: string, source: string | undefined) =>
	source !== undefined && hasPageExample(source, page)
		? `\n  On this page pass it the props of examples.${page} in that file: its content and variant here.`
		: '';

const variantRule =
	"Variant: what this page draws differently from the pages before it comes from props, never from a changed default. Its content (title, subtitle, actions, items) goes through the props the part has; add an optional prop where it has none. Its own size, padding, border, corners or fills are one new value of an optional prop named for its axis (`tone`, `variant`, `density`, `size`, defaulting to `variant`) and its value for its meaning, never a page name or pixel value (add the prop when the part has none), which this page's example sets; without that value the part draws exactly what it draws today. A width, height, border or radius the file fixes for an earlier page stays that page's: this page gets its own under the new value, as its contract rows and crop give them.";

/** Pure: where a page's example and variant go once the shared file would pass its line limit. */
function companionRule({ target, extended }: BuildPart) {
	const stem = target
		.split('/')
		.at(-1)!
		.replace(/\.[^.]+$/, '');
	return `Size: keep ${target} under 220 lines. When this page would pass that, give its example a file of its own, ${stem}.examples/${extended}.ts exporting \`const ${extended}\`, named in \`export const examples\` of ${stem}.examples.ts, which the part re-exports with \`export { example, examples } from './${stem}.examples'\`; move the entries already there unchanged. Markup of this page's variant may go in ${stem}.${extended}.svelte. Files beside the part whose names start with ${stem}. are checked and landed with it; no other new file is.`;
}

const propsRule =
	"Keep every existing prop with its name, type and default; a new prop must be optional and default to today's behaviour.";

/** Pure: how a part is extended for one more page: by addition, with every earlier page kept. */
export function extendRules(part: BuildPart): string[] {
	const frozen = [...(part.tests?.existing ?? []), ...(part.tests?.users ?? [])];
	return [
		...(part.reason
			? [
					`What differs today, as the shared tester measured this part with the example it has: ${part.reason.slice(0, toldLimit)}`
				]
			: []),
		'Start from the file as it is: read it first and add only what this page needs. Keep its other props, markup, imports and behaviour.',
		variantRule,
		companionRule(part),
		propsRule,
		frozen.length
			? `Existing tests are read-only. They must pass unchanged after your edit, and the task refuses a change to any of them:\n${frozen.map((file) => `- ${file}`).join('\n')}`
			: 'Existing tests are read-only: the task refuses a change to any test file that is already there.',
		`Put the assertions for what is new in the new file ${part.test}; never in an existing test.`
	];
}

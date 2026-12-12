import { z } from 'zod';
import { modelError } from './factoryRunOutput';
import { uiNavigation, type UiNavigation } from './factoryRunUiNavigation';

import type { CandidateFeedback, Guidance } from './factoryRunNavigationExamples.types';
export type { CandidateFeedback } from './factoryRunNavigationExamples.types';

export const feedbackKey = 'candidate feedback';
export const candidateFeedback = z.discriminatedUnion('stage', [
	z.strictObject({
		stage: z.literal('navigation'),
		path: z.string(),
		reason: z.enum([
			'dynamic link value',
			'unknown destination',
			'link label mismatch',
			'unknown stored destination',
			'unverified action',
			'unverified callback'
		])
	}),
	z.strictObject({
		stage: z.literal('fields'),
		reason: z.enum(['invalid pinned fields', 'unsupported pinned field usage'])
	}),
	z.strictObject({
		stage: z.literal('module'),
		reason: z.enum([
			'COMPILE_FAILED',
			'INVALID_MARKER',
			'DUPLICATE_MARKER',
			'MISSING_MARKER',
			'WRONG_PLACEMENT'
		])
	})
]);

function invalid(): never {
	throw modelError('E_UI_CODE_FACTS', 'Invalid bound UI navigation or candidate feedback.');
}

function verifiedRows(input: unknown, targets: readonly { path: string }[]) {
	const rows = uiNavigation.safeParse(input);
	if (!rows.success || rows.data.length !== targets.length) invalid();
	if (rows.data.some((row, i) => row.path !== targets[i].path)) invalid();
	return rows.data;
}

// Only the host can identify an eligible pre-render refusal. Never interpret exception text.
export function candidateGuidance(
	source: Record<string, unknown>,
	targets: readonly { path: string }[]
): Guidance {
	const result: Guidance = {};
	if (source.navigation !== undefined) result.navigation = verifiedRows(source.navigation, targets);
	if (source[feedbackKey] === undefined) return result;
	const parsed = candidateFeedback.safeParse(source[feedbackKey]);
	if (!parsed.success) invalid();
	if (parsed.data.stage === 'navigation') {
		const { path } = parsed.data;
		const prepared = source['prepared-targets'];
		if (!result.navigation?.some((row) => row.path === path)) invalid();
		if (
			!Array.isArray(prepared) ||
			!prepared.some((row) => row?.path === path && row.target === path)
		)
			invalid();
	}
	result[feedbackKey] = parsed.data;
	return result;
}

function anchors({ path, links }: UiNavigation[number]) {
	const lines = links.map(({ label, href }) => {
		const reload = href.startsWith('/?page=') ? ' data-sveltekit-reload' : '';
		return `<a href="${href}"${reload}>${label}</a>`;
	});
	return lines.length
		? ['Literal anchors for ' + path, ...lines].join('\n')
		: 'No links for ' + path;
}

function repairAdvice(issue: CandidateFeedback) {
	const request =
		'Correct the rejection in candidate feedback and return the complete file bundle. ';
	if (issue.stage === 'navigation')
		return (
			request +
			'Recheck every action in that file against its own literal anchors. Remove unlisted links and handlers.'
		);
	if (issue.stage === 'fields')
		return (
			request +
			'Check every property read, binding and key against the supplied field declarations. Remove unsupported access patterns.'
		);
	if (issue.reason === 'COMPILE_FAILED')
		return (
			request + 'Check Svelte syntax, TypeScript declarations and balanced markup in every file.'
		);
	return (
		request +
		'Match the mandatory parts map exactly. Put a literal data-part marker on one element per part in its assigned file.'
	);
}

export function guidancePrompt(facts: Guidance) {
	const issue = facts[feedbackKey];
	const lines = issue ? [repairAdvice(issue)] : [];
	if (facts.navigation?.length)
		lines.push(
			'Keep each action separate even when destinations repeat. Branch around complete anchors when needed. No indexing to select labels, destinations or reload behavior. No computed href or labels. No computed reload attributes. No fallbacks for link values, including ?? or ||. Use bare data-sveltekit-reload only for /?page= links and omit it everywhere else.',
			...facts.navigation.map(anchors)
		);
	return lines.length ? '\n' + lines.join('\n') + '\n' : '';
}

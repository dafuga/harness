import { z } from 'zod';
import { modelError } from './factoryRunOutput';
import { uiNavigation, type UiNavigation } from './factoryRunUiNavigation';

import type { PropTarget } from './factoryRunPropDeclarations.types';
import type { CandidateFeedback, Guidance } from './factoryRunNavigationExamples.types';
export type { CandidateFeedback } from './factoryRunNavigationExamples.types';

export const feedbackKey = 'candidate feedback';
export const candidateFeedback = z.union([
	z.strictObject({
		stage: z.literal('api'),
		path: z.string(),
		prop: z.string(),
		reason: z.enum(['missing prop', 'prop type mismatch', 'prop optionality mismatch'])
	}),
	z.strictObject({
		stage: z.literal('api'),
		path: z.string(),
		reason: z.enum(['unexpected required prop', 'unexpected optional prop'])
	}),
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

function verifyTarget(
	issue: CandidateFeedback,
	prepared: unknown,
	targets: readonly PropTarget[],
	navigation?: UiNavigation
) {
	if (!('path' in issue)) return;
	const { path } = issue;
	if (
		!Array.isArray(prepared) ||
		!prepared.some((row) => row?.path === path && row.target === path)
	)
		invalid();
	if (issue.stage === 'navigation') {
		if (!navigation?.some((row) => row.path === path)) invalid();
		return;
	}
	const matches = targets.filter((t) => t.path === path);
	if (matches.length !== 1) invalid();
	if ('prop' in issue && !matches[0].props.some((p) => p.name === issue.prop)) invalid();
}

// Only the host can identify an eligible pre-render refusal. Never interpret exception text.
export function candidateGuidance(
	source: Record<string, unknown>,
	targets: readonly PropTarget[]
): Guidance {
	const result: Guidance = {};
	if (source.navigation !== undefined) result.navigation = verifiedRows(source.navigation, targets);
	if (source[feedbackKey] === undefined) return result;
	const parsed = candidateFeedback.safeParse(source[feedbackKey]);
	if (!parsed.success) invalid();
	verifyTarget(parsed.data, source['prepared-targets'], targets, result.navigation);
	result[feedbackKey] = parsed.data;
	return result;
}

function anchors({ path, links }: UiNavigation[number]) {
	const lines = links.map(({ label, href }) => {
		const reload = href.startsWith('/?page=') ? ' data-sveltekit-reload' : '';
		return `<a href="${href}"${reload}>${label}</a>`;
	});
	if (!lines.length) return 'No links for ' + path;
	const pageLabels = links
		.filter((link) => link.href.startsWith('/?page='))
		.map((link) => link.label);
	if (pageLabels.length)
		lines.push(
			'Required data-sveltekit-reload on ' +
				pageLabels.join(', ') +
				'. Keep the bare attribute on every one of these anchors.'
		);
	return ['Literal anchors for ' + path, ...lines].join('\n');
}

function repairAdvice(issue: CandidateFeedback) {
	const request =
		'Correct the rejection in candidate feedback and return the complete file bundle. ';
	if (issue.stage === 'api')
		return (
			request +
			'Use the verbatim props for the identified file. Restore all pinned top-level and nested fields and remove any extra props.'
		);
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

const selections = [
	{
		plan: '33e963686bbffc72f169cc976fb18ec2da862f89840757f7369729a347738012',
		item: 'task',
		page: 'HubTasksPage',
		tile: 'WorkTaskTile'
	},
	{
		plan: 'fbacc5307f50a5cbb0179ba32330a07334f7b3d9fdd6c8fdd7d55a5ec2faca6e',
		item: 'project',
		page: 'HubProjectsPage',
		tile: 'ProjectSummaryTile'
	}
];

export function selectionGuidance(design: unknown, targets: PropTarget[]): string {
	const parsed = z.object({ planSha256: z.string() }).safeParse(design);
	if (!parsed.success) return '';
	const pin = selections.find((entry) => entry.plan === parsed.data.planSha256);
	if (!pin || targets.length !== 2) return '';
	const page = targets.find(
		(t) => t.path === 'packages/hub/src/built/pages/' + pin.page + '.svelte'
	);
	const tile = targets.find(
		(t) => t.path === 'packages/hub/src/components/projects-sessions/' + pin.tile + '.svelte'
	);
	if (!page?.props.some((p) => p.name === pin.item + 's' && p.type.startsWith('{ id: string;')))
		return '';
	if (!tile?.props.some((p) => p.name === 'id' && p.type === 'string')) return '';
	const key = 'data-' + pin.item + '-id';
	return [
		'Render the complete responsive card grid in the page and the same individual card in the tile.',
		'The approved selection control is markup for parent event delegation. It must appear on every card in both targets.',
		`Render <button type="button" ${key}={row.id}>Open ${pin.item}</button> with the current row identifier. Inside each button after the label draw a right-facing inline SVG arrow with a shaft and chevron, never a text glyph. In the tile use ${key}={id}.`,
		pin.item === 'task'
			? 'Use iconKind (document, calendar, house, wheel) to draw the corresponding small line icon in inline SVG, with a generic fallback. Do not print the icon key or compare project names. Reserve about 116px desktop, 80px tablet, 64px phone between subtitle and cards for the switch and its margins.'
			: 'Draw the supplied mark (checkerboard of five filled squares, calendar, house) as a crisp inline SVG inside a rounded square. Never print these keys. For a missing mark use the first initial. Keep each identity legible at every width. Keep the count badge beside the heading and the subtitle just below it.',
		'Constrain the standalone tile root with width: 100% and max-width: 320px so its identity, title and button fit together. Never constrain the entire page grid.',
		'The host already supplies all outer insets. Use the full available width with zero outer padding. Reserve space for the switch only on Tasks. Keep cards square, page and tile titles compact enough to fit narrow cards, and use supplied icons without checking example names.',
		'Match the gold lead button, outlined secondary buttons, distinct icons and sheet spacing. Never add event handlers or routing.'
	].join(' ');
}

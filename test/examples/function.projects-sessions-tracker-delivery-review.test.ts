import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	deliveryReviewKind,
	isReviewScreenshot,
	pinnedDesignSource,
	reviewScreenshotMax
} from '../../src/utils/projects-sessions/trackerDeliveryReview';

const unitId = 'function.projects-sessions-tracker-delivery-review';
const symbol = 'deliveryReviewKind';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

test('recognizes versioned design and plan questions', () => {
	const design = 'Review the design (abcdef012345)?';
	const plan = 'Review the plan (000000000000)?';
	expect(deliveryReviewKind(design)).toBe('design');
	expect(deliveryReviewKind(plan)).toBe('plan');
	record('recognizes-versioned-questions', [
		{ name: 'versioned design question', input: design, output: 'design' },
		{ name: 'versioned plan question', input: plan, output: 'plan' }
	]);
});

test('rejects anything else as a delivery review', () => {
	const rejected = [
		null,
		undefined,
		'',
		'Review the design?',
		'Review the design (ABCDEF012345)?',
		'Review the design (abcdef01234)?',
		'Review the code (abcdef012345)?',
		'Review the plan (abcdef012345)? please'
	];
	for (const question of rejected) expect(deliveryReviewKind(question)).toBeNull();
	record(
		'rejects-other-questions',
		rejected.map((input) => ({ name: `rejects ${String(input)}`, input, output: null }))
	);
});

test('only bounded png, jpeg or webp data URLs are screenshots', () => {
	expect(reviewScreenshotMax).toBe(200000);
	const accepted = [
		'data:image/png;base64,AAAA',
		'data:image/jpeg;base64,AA==',
		'data:image/webp;base64,AAAA'
	];
	const rejected = [
		'data:image/gif;base64,AAAA',
		'data:image/png;base64,',
		'data:image/png;base64,AA AA'
	];
	for (const image of accepted) expect(isReviewScreenshot(image)).toBe(true);
	for (const image of rejected) expect(isReviewScreenshot(image)).toBe(false);
	const prefix = 'data:image/png;base64,';
	const atLimit = prefix + 'A'.repeat(reviewScreenshotMax - prefix.length);
	expect(isReviewScreenshot(atLimit)).toBe(true);
	expect(isReviewScreenshot(atLimit + 'A')).toBe(false);
	record('screenshot-bounds', [
		...accepted.map((input) => ({ name: 'accepted image', input, output: true })),
		...rejected.map((input) => ({ name: 'rejected image', input, output: false })),
		{ name: 'exactly at limit', input: atLimit.length, output: true },
		{ name: 'one character over limit', input: atLimit.length + 1, output: false }
	]);
});

test('only commit-pinned GitHub design addresses are parsed, lowercased', () => {
	const sha = 'ABCDEF0123'.repeat(4);
	const url = `https://github.com/Example/Repo/tree/${sha}/designs/Cards/`;
	const parsed = { repo: 'example/repo', commit: sha.toLowerCase(), name: 'Cards' };
	expect(pinnedDesignSource(url)).toEqual(parsed);
	expect(pinnedDesignSource('https://github.com/a/b/tree/main/designs/cards')).toBeNull();
	expect(pinnedDesignSource(`https://example.com/a/b/tree/${sha}/designs/cards`)).toBeNull();
	expect(pinnedDesignSource(undefined)).toBeNull();
	expect(pinnedDesignSource('')).toBeNull();
	record('pinned-design-address', [
		{ name: 'commit-pinned design url', input: url, output: parsed },
		{ name: 'branch url', input: 'https://github.com/a/b/tree/main/designs/cards', output: null },
		{
			name: 'other host url',
			input: `https://example.com/a/b/tree/${sha}/designs/cards`,
			output: null
		},
		{ name: 'undefined url', input: undefined, output: null },
		{ name: 'empty url', input: '', output: null }
	]);
});

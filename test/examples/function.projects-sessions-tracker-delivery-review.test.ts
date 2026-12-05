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
const evidence = 'examples-cases';

const pngPrefix = 'data:image/png;base64,';
const boundaryImage = pngPrefix + 'A'.repeat(reviewScreenshotMax - pngPrefix.length);
const oversizedImage = boundaryImage + 'A';

function screenshotDescriptor(image: string) {
	return { prefix: image.slice(0, pngPrefix.length), length: image.length };
}

test('recognizes versioned design and plan questions', () => {
	const design = 'Review the design (abcdef012345)?';
	const plan = 'Review the plan (000000000000)?';
	expect(deliveryReviewKind(design)).toBe('design');
	expect(deliveryReviewKind(plan)).toBe('plan');
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'recognizes-versioned-questions',
			evidence,
			file: 'recognizes-versioned-questions.json'
		},
		[
			{ name: 'versioned design question', input: design, output: 'design' },
			{ name: 'versioned plan question', input: plan, output: 'plan' }
		]
	);
});

test('rejects questions that are not versioned delivery reviews', () => {
	const rejected: Array<string | null | undefined> = [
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
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'rejects-other-questions',
			evidence,
			file: 'rejects-other-questions.json'
		},
		rejected.map((question, index) => ({
			name: `rejected question ${index + 1}`,
			input: question ?? null,
			output: null
		}))
	);
});

test('accepts only bounded png, jpeg or webp data URL screenshots', () => {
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
	expect(isReviewScreenshot(boundaryImage)).toBe(true);
	expect(isReviewScreenshot(oversizedImage)).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'screenshot-bounds',
			evidence,
			file: 'screenshot-bounds.json'
		},
		[
			...accepted.map((image) => ({
				name: 'bounded data URL accepted',
				input: image,
				output: true
			})),
			...rejected.map((image) => ({
				name: 'malformed data URL rejected',
				input: image,
				output: false
			})),
			{
				name: 'payload at the character limit accepted',
				input: screenshotDescriptor(boundaryImage),
				output: true
			},
			{
				name: 'payload one character over the limit rejected',
				input: screenshotDescriptor(oversizedImage),
				output: false
			}
		]
	);
});

test('parses only commit-pinned GitHub design addresses, lowercased', () => {
	const sha = 'ABCDEF0123'.repeat(4);
	const pinned = `https://github.com/Example/Repo/tree/${sha}/designs/Cards/`;
	const branch = 'https://github.com/a/b/tree/main/designs/cards';
	const foreign = `https://example.com/a/b/tree/${sha}/designs/cards`;
	expect(pinnedDesignSource(pinned)).toEqual({
		repo: 'example/repo',
		commit: sha.toLowerCase(),
		name: 'Cards'
	});
	expect(pinnedDesignSource(branch)).toBeNull();
	expect(pinnedDesignSource(foreign)).toBeNull();
	expect(pinnedDesignSource(undefined)).toBeNull();
	expect(pinnedDesignSource('')).toBeNull();
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'pinned-design-address',
			evidence,
			file: 'pinned-design-address.json'
		},
		[
			{
				name: 'commit-pinned address is lowercased',
				input: pinned,
				output: { repo: 'example/repo', commit: sha.toLowerCase(), name: 'Cards' }
			},
			{ name: 'branch address is rejected', input: branch, output: null },
			{ name: 'non-GitHub host is rejected', input: foreign, output: null },
			{ name: 'undefined address is rejected', input: null, output: null },
			{ name: 'empty address is rejected', input: '', output: null }
		]
	);
});

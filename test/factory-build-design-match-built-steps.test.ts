import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
const summary = (matchPercent: number) => ({
	targetPercent: 90,
	passed: matchPercent >= 90,
	minMatchPercent: matchPercent,
	comparisons: [
		{
			cropId: 'component-TaskCard-default-phone',
			state: 'default',
			viewport: 'phone',
			referenceFile: 'reference-crops/component-TaskCard-default-phone.png',
			referenceSha256: 'a'.repeat(64),
			matchPercent,
			exactMatch: matchPercent === 100,
			perceptualMatchPercent: matchPercent,
			offsetX: 0,
			offsetY: 0,
			passed: matchPercent >= 90,
			result: { passed: matchPercent >= 90 }
		}
	]
});

async function builtStep(rel: string, name: string) {
	const url = pathToFileURL(join(process.cwd(), rel)).href;
	const mod = (await import(/* @vite-ignore */ url)) as Record<string, unknown>;
	return mod[name] as (...args: never[]) => Promise<Record<string, unknown>>;
}

test('built code-part forwards design-match feedback to the build model', async () => {
	const execute = await builtStep(
		'output/built-factories/UIBuildFactory/steps/code-part/code-part.ts',
		'executeCodePart'
	);
	let seen: Record<string, unknown> = {};
	const deps = {
		tools: {},
		model: async (req: Record<string, unknown>) => {
			seen = req;
			return { 'ui-part-code': '{}' };
		}
	};
	const input = {
		'wave-work': {},
		'prepared-targets': [],
		'judge-rows': [],
		'design-match-feedback': 'component-TaskCard-default-phone: match 62%, target 90%'
	};
	await execute(input as never, deps as never);
	const facts = seen.facts as Record<string, unknown>;
	expect(facts['design-match-feedback']).toContain('match 62%');
	expect(String(seen.prompt)).toContain('design-match-feedback');

	seen = {};
	await execute(
		{ 'wave-work': {}, 'prepared-targets': [], 'judge-rows': [] } as never,
		deps as never
	);
	expect(seen.facts as Record<string, unknown>).not.toHaveProperty('design-match-feedback');
});

test('built eye-review attaches tester designMatch to part-review-result', async () => {
	const execute = await builtStep(
		'output/built-factories/UIBuildFactory/steps/test-part-and-eye-review/test-part-and-eye-review.ts',
		'executeTestPartAndEyeReview'
	);
	const designMatch = summary(62);
	let seenFacts: Record<string, unknown> = {};
	const deps = {
		'part-tester': async () => ({
			ok: true,
			passed: true,
			referenceComparisons: designMatch.comparisons,
			designMatch
		}),
		model: async (req: Record<string, unknown>) => {
			seenFacts = req.facts as Record<string, unknown>;
			return {
				'part-review-result': {
					passed: true,
					results: [
						{
							part: 'TaskCard',
							target: 'src/TaskCard.svelte',
							testerPassed: true,
							eyeReviewPassed: true,
							passed: true
						}
					]
				}
			};
		}
	};
	const input = {
		'module-test-result': { passed: true },
		'ui-part-code': '{}',
		'judge-rows': [{ part: 'TaskCard', target: 'src/TaskCard.svelte' }]
	};
	const out = await execute(input as never, deps as never);
	const review = out['part-review-result'] as Record<string, unknown>;
	expect(review.designMatch).toMatchObject({ passed: false, minMatchPercent: 62 });
	const testerResults = seenFacts['part-tester-results'] as Record<string, unknown>[];
	expect(testerResults[0]).toMatchObject({ designMatch: { minMatchPercent: 62 } });
});

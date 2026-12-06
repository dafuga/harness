import { scoreDesignPlan } from '../scripts/score-design-plan';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { readDesignRun, validateDesign } from '../scripts/score-build-plan/designInputs';
import { compareDesign } from '../scripts/score-build-plan/designComparison';

const board = { path: 'designs/Lists.html', blob: 'board-one' };
const rect = { x: 2, y: 3, width: 20, height: 5 };
const fields = [
	{ name: 'List title', description: 'Visible card title' },
	{ name: 'List area', description: 'Personal or work' }
];
const raw = {
	page: 'Lists',
	root: 'List overview',
	board,
	parts: [
		{
			name: 'List overview',
			description: 'List overview',
			scope: 'main',
			uses: ['List card'],
			rect
		},
		{
			name: 'List card',
			description: 'Opens one list',
			scope: 'shared',
			action: 'reuse',
			library: 'List card',
			uses: [],
			rect
		}
	],
	needs: fields
};
const links = {
	parts: [
		{ reference: 'List card', generated: 'Checklist tile', reason: 'Both open the selected list.' }
	],
	needs: fields.map((n) => ({
		reference: n.name,
		generated: 'List metadata',
		reason: 'Includes the title and area.'
	}))
};
function sample() {
	const ref = validateDesign(raw);
	const generated = validateDesign({
		...raw,
		parts: [
			{ ...raw.parts[0], uses: ['Checklist tile'] },
			{
				...raw.parts[1],
				name: 'Checklist tile',
				scope: 'main',
				action: 'build',
				rect: { ...rect, width: 10 }
			}
		],
		needs: [{ name: 'List metadata', description: 'Title and area' }]
	});
	return { ref, generated };
}

it('resolves reviewed design meaning, compares direct uses, and keeps placement, reuse and overlap independent', () => {
	const { ref, generated } = sample();
	const result = compareDesign(ref, generated, links);
	expect(result.parts.found).toBe(2);
	expect(result.visual[0]).toMatchObject({
		ref: { scope: 'shared' },
		gen: { scope: 'main' },
		iou: 0.5,
		decision: false
	});
	expect(result.needs).toMatchObject({ found: 2, missed: [], extra: [] });
	expect(result.edges).toEqual({ found: 1, missed: [], extra: [] });
});

it('requires evidence for differently named concepts, even with identical crop geometry or a shared code ID', () => {
	const { ref, generated } = sample();
	const result = compareDesign(ref, generated, { parts: [], needs: [] });
	expect(result.parts.found).toBe(1);
	expect(result.needs.found).toBe(0);
	expect(result.edges).toMatchObject({ found: 0, missed: ['List overview → List card'] });
	expect(() => readDesignRun({ result: { modules: [{ id: 'shared-code-id' }] } })).toThrow();
});

it('rejects duplicate or stale correspondence names and withholds IoU for different boards', () => {
	const { ref, generated } = sample();
	expect(() =>
		compareDesign(ref, generated, { ...links, parts: [...links.parts, ...links.parts] })
	).toThrow('Conflicting');
	expect(() =>
		compareDesign(ref, generated, {
			...links,
			parts: [{ ...links.parts[0], generated: 'Unknown' }]
		})
	).toThrow('unknown');
	expect(
		compareDesign(ref, { ...generated, board: { ...board, blob: 'other' } }, links).visual[0].iou
	).toBeUndefined();
});

const directory = 'specification/evidence/build-plans/scores';
const fixtures = 'test/support/build-plan-scores';
const cases = [
	['design', 'detail', '13 | 3 | 23'],
	['design', 'index', '5 | 5 | 4'],
	['canonical', 'detail', '13 | 3 | 21'],
	['canonical', 'index', '6 | 4 | 9']
];
it.each(cases)('replays the %s %s report through the CLI', (run, page, expected) => {
	const cmd = [
		'scripts/score-design-plan.ts',
		'--reference',
		fixtures + '/design-reference/' + page + '.json',
		'--generated',
		fixtures + '/' + run + '-runs/' + page + '.json',
		'--review',
		fixtures + '/' + run + '-review/' + page + '.json'
	];
	const output = execFileSync('bun', cmd, { encoding: 'utf8' });
	expect(output).toBe(readFileSync(directory + '/' + run + '-' + page + '.md', 'utf8'));
	expect(output).toContain('| All visual parts | ' + expected + ' |');
});

it('requires the scorer input paths', async () => {
	await expect(scoreDesignPlan([])).rejects.toThrow('--reference');
});

it('reads a plan run whose shared control carries sizeVariants', () => {
	const parsed = readDesignRun({
		result: {
			basis: 'approved design',
			name: 'ExamplePage',
			main: [
				{ name: 'ExamplePage', description: 'Whole page', usedBy: [], image: 'artboard-0.png' },
				{
					name: 'Hero form',
					description: 'Hero section',
					usedBy: ['ExamplePage'],
					image: 'main-0.png'
				}
			],
			shared: [
				{
					name: 'Action button',
					description: 'Action button',
					usedBy: ['Hero form'],
					image: 'shared-0.png',
					designMatch: null,
					sizeVariants: [
						{ size: '80x28', width: 80, height: 28, elementId: 'e7', usedBy: ['Hero form'] }
					]
				}
			],
			data: [],
			pictures: [
				{ file: 'artboard-0.png', x: 0, y: 0, width: 600, height: 400 },
				{ file: 'main-0.png', x: 16, y: 16, width: 320, height: 60 },
				{ file: 'shared-0.png', x: 190, y: 20, width: 140, height: 40 }
			],
			generation: {
				artboard: board.path,
				artboardBlob: board.blob,
				steps: [
					{
						stage: 'shared',
						attempt: 1,
						model: 'claude-haiku-5-5',
						effort: 'medium',
						costUsd: 0,
						minutes: 0.1
					}
				]
			}
		},
		inputs: { library: [] }
	});
	expect(parsed.page.parts.filter((p) => p.scope === 'shared').map((p) => p.name)).toEqual([
		'Action button'
	]);
});

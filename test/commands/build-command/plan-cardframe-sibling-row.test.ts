import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	dedupeSharedReuseEntries,
	duplicateSharedReuseFault
} from '../../../src/commands/development-tooling/build-command/dedupeSharedReuse';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import {
	coveredInside,
	oversizedPart
} from '../../../src/commands/development-tooling/build-command/oversizedParts';
import {
	partsSheetReviewFault,
	runPartsSheetReview
} from '../../../src/commands/development-tooling/build-command/partsSheetReview';
import {
	drawnAlike,
	likeSiblings
} from '../../../src/commands/development-tooling/build-command/repeatedInstance';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';
import { cropPng } from './planApprovalFixture';

type Rect = [number, number, number, number];
type ElSpec = [string, string, string, Rect, Partial<Elements[number]>?];

const el = ([id, parent, tag, [x, y, width, height], extra]: ElSpec): Elements[number] => ({
	id,
	parent,
	tag,
	role: '',
	label: '',
	text: '',
	size: `${width}x${height}`,
	rect: { x, y, width, height },
	painted: false,
	trimmed: false,
	...extra
});

const divider = 'bg:none;fg:rgb(26, 35, 48);border:rgb(217, 213, 196)';

/** Exact HubComputerDetailDialog Resource metrics card DOM from run-GmyyII (wb684m). */
const resourceMetricsElements: Elements = [
	el(['e205', '-', 'div', [427, 438, 586, 174], { painted: true }]),
	el(['e206', 'e205', 'div', [444, 453, 552, 42], { painted: false, style: '' }]),
	el(['e207', 'e206', 'span', [444, 463, 32, 22], { text: 'RAM' }]),
	el(['e208', 'e206', 'span', [862, 463, 134, 22], { text: '4.2 GB free of 32 GB' }]),
	el(['e209', 'e205', 'div', [444, 504, 552, 42], { painted: true, style: divider }]),
	el(['e210', 'e209', 'span', [444, 515, 99, 21], { text: 'CPU · 1 minute' }]),
	el(['e211', 'e209', 'span', [727, 515, 269, 21], { text: '6.4 load / 8 cores' }]),
	el(['e212', 'e205', 'div', [444, 555, 552, 42], { painted: true, style: divider }]),
	el(['e213', 'e212', 'span', [444, 566, 83, 21], { text: 'Startup disk' }]),
	el(['e214', 'e212', 'span', [925, 566, 71, 21], { text: '48 GB free' }])
];

const sharedRow = (name: string, designMatch: string, image: string, usedBy: string[]) => ({
	name,
	description: name,
	usedBy,
	decision: 'reuse',
	designMatch,
	image
});
const gmyyIIPlan = (usedBy: string[]) => ({
	main: [
		['HubComputerDetailDialog', 'artboard-0.png'],
		['Health summary', 'main-0.png'],
		['Resource metrics', 'main-1.png'],
		['Running sessions', 'main-2.png']
	].map(([name, image]) => ({ name, description: name, image })),
	shared: [
		sharedRow('CardFrame', 'CardFrame', 'shared-0.png', usedBy),
		sharedRow('LabelValuePair', 'LabelValuePair', 'shared-1.png', ['Resource metrics'])
	]
});

function siblingSplitFixture(): { stages: PlanSections; review: Review } {
	const ok = {
		verdict: 'OK',
		reason: 'ok',
		separate: false,
		problem: 'none' as const,
		priorFailures: [],
		retries: []
	};
	const rows: [string, string, string[], string, Rect][] = [
		['HubComputerDetailDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 960]],
		['LabelValuePair', 'shared-1.png', ['e206'], 'claude-haiku-5-5', [444, 453, 552, 42]],
		['Resource metrics row', 'shared-3.png', ['e209'], 'code', [444, 504, 552, 42]]
	];
	const sharedPart = (name: string, library: string) => ({
		name,
		description: name,
		usedBy: ['Resource metrics'],
		decision: 'reuse' as const,
		library
	});
	return {
		stages: {
			main: { sections: [{ name: 'Resource metrics', description: 'Three resource rows.' }] },
			shared: {
				components: [
					sharedPart('LabelValuePair', 'LabelValuePair'),
					sharedPart('Resource metrics row', 'DetailRow')
				]
			}
		},
		review: {
			pictures: rows.map(([name, file, , , [x, y, width, height]]) => ({
				name,
				file,
				x,
				y,
				width,
				height,
				sha256: file,
				bytes: Buffer.alloc(0)
			})),
			visual: rows.map(([name, image, elementIds, model]) => ({
				name,
				image,
				sha256: image,
				elementIds,
				model,
				...ok
			}))
		}
	};
}

const dupFinding = {
	category: 'duplicate-crop',
	parts: ['Health summary', 'CardFrame'],
	reason: 'Same card.'
};

test('hrgtn4: partsSheetReview passes usedBy and exempts multi-use CardFrame wrapper', () =>
	withTempRepo(async ({ root }) => {
		const [run, replies] = [join(root, 'run-GmyyII'), join(root, 'replies-GmyyII')];
		await mkdir(run, { recursive: true });
		await mkdir(replies, { recursive: true });
		for (const f of ['artboard-0.png', 'main-0.png', 'main-1.png', 'main-2.png', 'shared-0.png']) {
			await writeFile(join(run, f), cropPng(240, 120));
		}
		const reply = {
			inputs: { prompt: '' },
			measurement: { model: 'haiku', costUsd: 0 },
			output: { passed: false, findings: [dupFinding] }
		};
		await writeFile(join(replies, 'step-parts-sheet-review-1.json'), JSON.stringify(reply));
		const plan = gmyyIIPlan(['Health summary', 'Resource metrics', 'Running sessions']);
		const session = {
			input: { name: 'HubComputerDetailDialog', cwd: root, budget: 1, replies },
			run,
			attempts: []
		};
		const verdict = await runPartsSheetReview(run, 'HubComputerDetailDialog', session, plan);
		expect(verdict).toEqual({ passed: true, findings: [] });
		expect(await partsSheetReviewFault(run, plan)).toBeUndefined();
		const stepFile = join(run, 'step-parts-sheet-review-1.json');
		const { inputs } = JSON.parse(await readFile(stepFile, 'utf8')) as {
			inputs: { prompt: string };
		};
		expect(inputs.prompt).toContain(
			'"usedBy":["Health summary","Resource metrics","Running sessions"]'
		);
		expect(inputs.prompt).toMatch(/multi-use.*wrapper frame/i);
	}));

test('hrgtn4: partsSheetReviewFault still rejects single-use CardFrame duplicate', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-single-use');
		await mkdir(run, { recursive: true });
		const reviewJson = JSON.stringify({ passed: false, findings: [dupFinding] });
		await writeFile(join(run, 'parts-sheet-review.json'), reviewJson);
		const fault = await partsSheetReviewFault(run, gmyyIIPlan(['Health summary']));
		expect(fault).toMatch(/duplicate-crop.*Health summary, CardFrame/i);
	}));

test('hrgtn4: divider-only sibling rows are likeSiblings so oversizedParts sees LabelValuePair coverage', () => {
	expect(likeSiblings(resourceMetricsElements, 'e206').map((e) => e.id)).toEqual(['e209', 'e212']);
	expect(drawnAlike(resourceMetricsElements, 'e206', 'e209')).toBe(true);
	const oversize = oversizedPart(resourceMetricsElements, ['e205']);
	expect(oversize?.needs).toHaveLength(1);
	expect(oversize?.needs[0].instances).toEqual(expect.arrayContaining(['e206', 'e209', 'e212']));
	expect(
		coveredInside(
			resourceMetricsElements,
			oversize!.needs[0],
			{ name: 'Resource metrics', ids: ['e205'], usedBy: [] },
			[{ name: 'LabelValuePair', ids: ['e206'], usedBy: ['Resource metrics'] }]
		)
	).toBe(true);
});

test('hrgtn4: dedupeSharedReuseEntries merges sibling-row split and duplicateSharedReuseFault guards it', () => {
	const { stages, review } = siblingSplitFixture();
	const visMap = new Map([
		['shared-1.png', ['e206']],
		['shared-3.png', ['e209']]
	]);
	const plan = {
		pictures: review.pictures,
		main: [{ name: 'HubComputerDetailDialog', image: 'artboard-0.png' }],
		shared: [
			sharedRow('LabelValuePair', 'LabelValuePair', 'shared-1.png', ['Resource metrics']),
			sharedRow('Resource metrics row', 'DetailRow', 'shared-3.png', ['Resource metrics'])
		],
		data: [],
		generation: { steps: [], costUsd: 0 }
	};
	expect(duplicateSharedReuseFault(plan, visMap, resourceMetricsElements)).toMatch(
		/LabelValuePair.*Resource metrics row/i
	);
	expect(dedupeSharedReuseEntries(resourceMetricsElements, stages, review)).toEqual([
		'shared-3.png'
	]);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['LabelValuePair']);
	expect(
		duplicateSharedReuseFault(
			{ ...plan, shared: [plan.shared[0]] },
			visMap,
			resourceMetricsElements
		)
	).toBeUndefined();
});

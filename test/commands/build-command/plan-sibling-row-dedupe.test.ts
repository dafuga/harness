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
	drawnAlike,
	likeSiblings
} from '../../../src/commands/development-tooling/build-command/repeatedInstance';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';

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
			{
				name: 'LabelValuePair',
				image: 'shared-1.png',
				decision: 'reuse',
				designMatch: 'LabelValuePair',
				usedBy: ['Resource metrics']
			},
			{
				name: 'Resource metrics row',
				image: 'shared-3.png',
				decision: 'reuse',
				designMatch: 'DetailRow',
				usedBy: ['Resource metrics']
			}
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

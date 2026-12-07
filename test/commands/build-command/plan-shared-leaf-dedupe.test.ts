import { expect, test } from 'vitest';
import {
	dedupeSharedReuseEntries,
	duplicateSharedReuseFault
} from '../../../src/commands/development-tooling/build-command/dedupeSharedReuse';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { SharedPart } from '../../../src/commands/development-tooling/build-command/settleSharedParts.types';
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

/** Exact HubComputerDetailDialog DOM from run-kGhGEp (wb684m). */
const runKGhGEpElements: Elements = [
	el(['e197', '-', 'div', [427, 288, 586, 133], { painted: true }]),
	el(['e198', 'e197', 'div', [444, 303, 552, 21], { text: 'High CPU · Low free memory' }]),
	el(['e205', '-', 'div', [427, 438, 586, 174], { painted: true }]),
	el(['e206', 'e205', 'div', [444, 453, 552, 42], { painted: false, style: '' }]),
	el(['e207', 'e206', 'span', [444, 463, 32, 22], { text: 'RAM' }]),
	el(['e208', 'e206', 'span', [862, 463, 134, 22], { text: '4.2 GB free of 32 GB' }]),
	el(['e209', 'e205', 'div', [444, 504, 552, 42], { painted: true, style: divider }]),
	el(['e210', 'e209', 'span', [444, 515, 99, 21], { text: 'CPU · 1 minute' }]),
	el(['e211', 'e209', 'span', [727, 515, 269, 21], { text: '6.4 load / 8 cores' }]),
	el(['e212', 'e205', 'div', [444, 555, 552, 42], { painted: true, style: divider }]),
	el(['e213', 'e212', 'span', [444, 566, 83, 21], { text: 'Startup disk' }]),
	el(['e214', 'e212', 'span', [925, 566, 71, 21], { text: '48 GB free' }]),
	el(['e217', '-', 'div', [444, 676, 552, 44], { painted: true }]),
	el(['e218', 'e217', 'a', [457, 688, 123, 21], { text: 'Review hub layout' }]),
	el(['e219', 'e217', 'span', [854, 687, 129, 22], { text: 'From Chief of Staff', painted: true }]),
	el(['e300', '-', 'div', [427, 800, 586, 80], { painted: true }]),
	el(['e301', 'e300', 'div', [444, 816, 552, 48], { painted: true }]),
	el(['e302', 'e301', 'span', [456, 828, 120, 22], { text: 'Sole item' }])
];

type RowSpec = [string, string, string[], Rect];

function makeReview(rows: RowSpec[]): Review {
	const ok = {
		verdict: 'OK',
		reason: 'ok',
		separate: false,
		problem: 'none' as const,
		model: 'claude-haiku-5-5',
		priorFailures: [],
		retries: []
	};
	return {
		pictures: rows.map(([name, file, , [x, y, width, height]]) => ({
			name,
			file,
			x,
			y,
			width,
			height,
			sha256: file,
			bytes: Buffer.alloc(0)
		})),
		visual: rows.map(([name, image, elementIds]) => ({
			name,
			image,
			sha256: image,
			elementIds,
			...ok
		}))
	};
}

const part = (name: string, library: string, usedBy: string[]): SharedPart => ({
	name,
	description: `${name} component.`,
	usedBy,
	decision: library ? 'reuse' : 'new',
	library
});

function makeFixture(labelIds: string[], labelBox: Rect): { stages: PlanSections; review: Review } {
	const stages: PlanSections = {
		main: { sections: [{ name: 'Resource metrics', description: 'Three metric rows.' }] },
		shared: {
			components: [
				part('CardFrame', 'CardFrame', ['Computer health', 'Resource metrics', 'Running sessions']),
				part('DetailRow', 'DetailRow', ['Resource metrics']),
				part('LabelValuePair', 'LabelValuePair', ['Resource metrics']),
				part('SessionCard', 'SessionCard', ['Running sessions'])
			]
		}
	};
	const review = makeReview([
		['HubComputerDetailDialog', 'artboard-0.png', [], [0, 0, 1440, 960]],
		['CardFrame', 'shared-0.png', ['e197'], [427, 288, 586, 133]],
		['DetailRow', 'shared-1.png', ['e206'], [444, 453, 552, 42]],
		['LabelValuePair', 'shared-2.png', labelIds, labelBox],
		['SessionCard', 'shared-3.png', ['e217'], [444, 676, 552, 44]]
	]);
	return { stages, review };
}

function makePlan(stages: PlanSections, review: Review) {
	const imgByName = new Map(review.visual.map((v) => [v.name, v.image]));
	return {
		pictures: review.pictures,
		main: [{ name: 'HubComputerDetailDialog', image: 'artboard-0.png' }],
		shared: stages.shared.components.map((c) => ({
			name: c.name,
			image: imgByName.get(c.name)!,
			decision: c.decision,
			designMatch: c.library,
			usedBy: c.usedBy
		})),
		data: [],
		generation: { steps: [], costUsd: 0 }
	};
}

test('xwkk8g (run-kGhGEp): dedupeSharedReuseEntries merges DetailRow [e206] + LabelValuePair [e207,e208] despite padded box difference', () => {
	const { stages, review } = makeFixture(['e207', 'e208'], [444, 463, 552, 22]);
	const visMap = new Map(review.visual.map((v) => [v.image, v.elementIds]));
	expect(duplicateSharedReuseFault(makePlan(stages, review), visMap, runKGhGEpElements)).toMatch(
		/DetailRow.*LabelValuePair/i
	);
	expect(dedupeSharedReuseEntries(runKGhGEpElements, stages, review)).toEqual(['shared-2.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual([
		'CardFrame',
		'DetailRow',
		'SessionCard'
	]);
	const afterVis = new Map(review.visual.map((v) => [v.image, v.elementIds]));
	expect(
		duplicateSharedReuseFault(makePlan(stages, review), afterVis, runKGhGEpElements)
	).toBeUndefined();
});

test('xwkk8g: dedupeSharedReuseEntries merges DetailRow [e206] + LabelValuePair [e210,e211] across sibling rows', () => {
	const { stages, review } = makeFixture(['e210', 'e211'], [444, 515, 552, 21]);
	const visMap = new Map(review.visual.map((v) => [v.image, v.elementIds]));
	expect(duplicateSharedReuseFault(makePlan(stages, review), visMap, runKGhGEpElements)).toMatch(
		/DetailRow.*LabelValuePair/i
	);
	expect(dedupeSharedReuseEntries(runKGhGEpElements, stages, review)).toEqual(['shared-2.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual([
		'CardFrame',
		'DetailRow',
		'SessionCard'
	]);
});

test('xwkk8g: keeps single-item container and sole child separate when both select single elements', () => {
	const stages: PlanSections = {
		main: { sections: [{ name: 'Sole section', description: 'One item.' }] },
		shared: {
			components: [
				part('OuterPanel', 'OuterPanel', ['Sole section']),
				part('SoleCard', 'SoleCard', ['Sole section'])
			]
		}
	};
	const review = makeReview([
		['HubComputerDetailDialog', 'artboard-0.png', [], [0, 0, 1440, 960]],
		['OuterPanel', 'shared-0.png', ['e300'], [427, 800, 586, 80]],
		['SoleCard', 'shared-1.png', ['e301'], [444, 816, 552, 48]]
	]);
	const visMap = new Map(review.visual.map((v) => [v.image, v.elementIds]));
	expect(
		duplicateSharedReuseFault(makePlan(stages, review), visMap, runKGhGEpElements)
	).toBeUndefined();
	expect(dedupeSharedReuseEntries(runKGhGEpElements, stages, review)).toEqual([]);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['OuterPanel', 'SoleCard']);
});

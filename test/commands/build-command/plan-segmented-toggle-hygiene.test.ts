import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import { separateMainAndSharedParts } from '../../../src/commands/development-tooling/build-command/mainSharedHygiene';
import { normalizeSegmentedControls } from '../../../src/commands/development-tooling/build-command/segmentedControlRole';
import type { SharedLibraryEntry } from '../../../src/commands/development-tooling/build-command/sharedLibraryCatalog.types';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

const makeEl = (
	id: string,
	parent: string,
	rect: [number, number, number, number],
	opts: Partial<Elements[number]> = {}
): Elements[number] => ({
	id,
	parent,
	tag: 'div',
	role: '',
	label: '',
	text: '',
	painted: false,
	trimmed: false,
	size: `${rect[2]}x${rect[3]}`,
	rect: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] },
	...opts
});

const hubTrackerTabElements: Elements = [
	makeEl('e51', '-', [0, 0, 1440, 600], { tag: 'main' }),
	makeEl('e58', 'e51', [252, 76, 122, 38], {
		role: 'tablist',
		painted: true,
		style: 'bg:rgb(242, 245, 250);border:rgb(212, 218, 227)'
	}),
	makeEl('e59', 'e58', [256, 80, 45, 30], {
		role: 'tab',
		text: 'All',
		painted: true,
		style: 'bg:rgb(224, 230, 239)'
	}),
	makeEl('e60', 'e58', [302, 80, 68, 30], { role: 'tab', text: 'Active' })
];

const makePic = (
	name: string,
	file: string,
	rect: [number, number, number, number],
	bytes: Buffer
) => ({
	name,
	file,
	x: rect[0],
	y: rect[1],
	width: rect[2],
	height: rect[3],
	sha256: sha(bytes),
	bytes
});

const makeVisual = (name: string, image: string, elementIds: string[], buf: Buffer) => ({
	name,
	image,
	elementIds,
	separate: false,
	verdict: 'OK' as const,
	problem: 'none' as const,
	reason: 'ok',
	model: 'code',
	sha256: sha(buf),
	priorFailures: [],
	retries: []
});

const splitStages = (): PlanSections => ({
	main: {
		sections: [
			{
				name: 'Status filter',
				description: "Tab filter directly below the top bar with two tabs, 'All' and 'Active'."
			}
		]
	},
	shared: {
		components: [
			{
				name: 'StatusFilterChip',
				description: "Selectable status filter tab. 'All' is 48x32 and 'Active' is 72x32.",
				usedBy: ['Status filter'],
				decision: 'reuse',
				library: 'StatusFilterChip'
			}
		]
	}
});

async function setupSplitRun(root: string, name: string) {
	const run = join(root, name);
	await mkdir(run, { recursive: true });
	const [board, toggle, chip] = [tinyPng(1440, 600), tinyPng(130, 46), tinyPng(48, 34)];
	await writeFile(join(run, 'artboard-0.png'), board);
	await writeFile(join(run, 'main-0.png'), toggle);
	await writeFile(join(run, 'shared-0.png'), chip);
	await writeFile(join(run, 'elements.json'), JSON.stringify(hubTrackerTabElements));
	const review: Review = {
		pictures: [
			makePic('HubTrackerOverviewPage', 'artboard-0.png', [0, 0, 1440, 600], board),
			makePic('Status filter', 'main-0.png', [248, 72, 130, 46], toggle),
			makePic('StatusFilterChip', 'shared-0.png', [254, 78, 48, 34], chip)
		],
		visual: [
			makeVisual('HubTrackerOverviewPage', 'artboard-0.png', [], board),
			makeVisual('Status filter', 'main-0.png', ['e58'], toggle),
			makeVisual('StatusFilterChip', 'shared-0.png', ['e59'], chip)
		]
	};
	return { run, stages: splitStages(), review };
}

async function runCheck(run: string, stages: PlanSections, review: Review) {
	const tableText = ['Non-visual modules', ...review.pictures.map((p) => `/${p.file})`)].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const picByName = new Map(review.pictures.map((p) => [p.name, p.file]));
	const plan = {
		pictures: review.pictures,
		main: [
			{ name: 'HubTrackerOverviewPage', image: 'artboard-0.png' },
			...stages.main.sections.map((s) => ({
				name: s.name,
				description: s.description,
				image: picByName.get(s.name)!
			}))
		],
		shared: stages.shared.components.map((c) => ({
			name: c.name,
			image: picByName.get(c.name)!,
			decision: c.decision,
			designMatch: c.library || null,
			usedBy: c.usedBy
		})),
		data: [],
		generation: {
			steps: [
				{ stage: 'data', costUsd: 0 },
				{ stage: 'main', costUsd: 0 },
				{ stage: 'shared', costUsd: 0 }
			],
			costUsd: 0
		}
	};
	return checkDesignPlan(run, plan, tableText, review.visual);
}

async function cleanSplit(root: string, name: string, catalog: SharedLibraryEntry[]) {
	const { run, stages, review } = await setupSplitRun(root, name);
	const sep = separateMainAndSharedParts(
		hubTrackerTabElements,
		stages,
		review,
		'HubTrackerOverviewPage'
	);
	for (const mv of sep.renameFiles) await rename(join(run, mv.from), join(run, mv.to));
	for (const file of sep.removeFiles) await rm(join(run, file), { force: true });
	const dropped = normalizeSegmentedControls(hubTrackerTabElements, stages, review, catalog);
	for (const file of dropped) await rm(join(run, file), { force: true });
	return { run, stages, review };
}

describe('bv6wey HubTrackerOverviewPage (run-pBNBxT): main/shared segmented toggle split', () => {
	test('checkDesignPlan rejects split between main Status filter and shared StatusFilterChip', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupSplitRun(root, 'run-pBNBxT-raw');
			await expect(runCheck(run, stages, review)).rejects.toThrow(/segmented/i);
		}));

	test('promotes main Status filter to one shared SegmentedControl and drops StatusFilterChip', () =>
		withTempRepo(async ({ root }) => {
			const noLib = await cleanSplit(root, 'run-pBNBxT-no-lib', [
				{ name: 'StatusFilterChip', aliases: [], roles: ['status-chip'] }
			]);
			expect(noLib.stages.main.sections).toEqual([]);
			expect(noLib.stages.shared.components).toHaveLength(1);
			expect(noLib.stages.shared.components[0]).toMatchObject({
				name: 'SegmentedControl',
				decision: 'new',
				library: '',
				usedBy: ['HubTrackerOverviewPage']
			});
			expect(noLib.review.pictures.map((p) => p.name)).toEqual([
				'HubTrackerOverviewPage',
				'SegmentedControl'
			]);
			expect(noLib.review.visual.map((v) => v.elementIds)).toEqual([[], ['e58']]);
			expect((await runCheck(noLib.run, noLib.stages, noLib.review)).passed).toBe(true);
		}));

	test('reuses SegmentedChoice when the shared library provides a segmented-control component', () =>
		withTempRepo(async ({ root }) => {
			const withLib = await cleanSplit(root, 'run-pBNBxT-with-lib', [
				{ name: 'StatusFilterChip', aliases: [], roles: ['status-chip'] },
				{ name: 'SegmentedChoice', aliases: ['SegmentedControl'], roles: ['segmented-control'] }
			]);
			expect(withLib.stages.main.sections).toEqual([]);
			expect(withLib.stages.shared.components).toHaveLength(1);
			expect(withLib.stages.shared.components[0]).toMatchObject({
				name: 'SegmentedChoice',
				decision: 'reuse',
				library: 'SegmentedChoice',
				usedBy: ['HubTrackerOverviewPage']
			});
		}));
});

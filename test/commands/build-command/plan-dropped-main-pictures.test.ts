import { createHash } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { DesignPicture } from '../../../src/commands/development-tooling/build-command/designPlanPictures';
import { designResult } from '../../../src/commands/development-tooling/build-command/generateDesignPlan';
import { separateMainAndSharedParts } from '../../../src/commands/development-tooling/build-command/mainSharedHygiene';
import { applyPlannedSharedMatches } from '../../../src/commands/development-tooling/build-command/plannedReuseMatch';
import type { PlanSections, Review } from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

const dialogElements: Elements = [
	{ id: 'e1', parent: '-', tag: 'main', role: '', label: '', text: '', size: '640x420', rect: { x: 0, y: 0, width: 640, height: 420 }, painted: false, trimmed: false },
	{ id: 'e2', parent: 'e1', tag: 'section', role: '', label: '', text: '', size: '300x100', rect: { x: 20, y: 20, width: 300, height: 100 }, painted: true, trimmed: false },
	{ id: 'e3', parent: 'e2', tag: 'span', role: '', label: '', text: 'This device', size: '120x20', rect: { x: 30, y: 30, width: 120, height: 20 }, painted: false, trimmed: false },
	{ id: 'e4', parent: 'e1', tag: 'div', role: '', label: '', text: '', size: '300x60', rect: { x: 20, y: 140, width: 300, height: 60 }, painted: true, trimmed: false },
	{ id: 'e5', parent: 'e4', tag: 'span', role: '', label: '', text: 'Keep safe', size: '100x20', rect: { x: 30, y: 155, width: 100, height: 20 }, painted: false, trimmed: false },
	{ id: 'e6', parent: 'e1', tag: 'div', role: 'group', label: 'Dialog actions', text: '', size: '300x50', rect: { x: 20, y: 240, width: 300, height: 50 }, painted: true, trimmed: false },
	{ id: 'e7', parent: 'e6', tag: 'button', role: 'button', label: '', text: 'Export', size: '100x36', rect: { x: 30, y: 247, width: 100, height: 36 }, painted: true, trimmed: false }
];

async function makeCrop(
	run: string,
	spec: { name: string; file: string; id?: string; box: { x: number; y: number; width: number; height: number } }
): Promise<{ picture: DesignPicture; visual: Visual }> {
	const bytes = tinyPng(spec.box.width, spec.box.height);
	await writeFile(join(run, spec.file), bytes);
	const digest = sha(bytes);
	return {
		picture: { name: spec.name, file: spec.file, ...spec.box, sha256: digest, bytes },
		visual: {
			name: spec.name,
			image: spec.file,
			sha256: digest,
			elementIds: spec.id ? [spec.id] : [],
			verdict: 'OK',
			model: 'code',
			reason: 'ok'
		}
	};
}

async function setupDroppedMainFixture(root: string, name: string, sharedZeroName: string, promoteZero: boolean) {
	const run = join(root, name);
	await mkdir(run, { recursive: true });
	await writeFile(join(run, 'elements.json'), JSON.stringify(dialogElements));
	const crops = await Promise.all([
		makeCrop(run, { name: 'VaultBackupDialog', file: 'artboard-0.png', box: { x: 0, y: 0, width: 640, height: 420 } }),
		makeCrop(run, { name: 'Device identity card', file: 'main-0.png', id: 'e2', box: { x: 16, y: 16, width: 308, height: 108 } }),
		makeCrop(run, { name: 'Backup notice', file: 'main-1.png', id: 'e4', box: { x: 16, y: 136, width: 308, height: 68 } }),
		makeCrop(run, { name: 'Dialog actions', file: 'main-2.png', id: 'e6', box: { x: 16, y: 236, width: 308, height: 58 } }),
		makeCrop(run, {
			name: sharedZeroName,
			file: 'shared-0.png',
			id: promoteZero ? 'e4' : 'e2',
			box: promoteZero ? { x: 16, y: 136, width: 308, height: 68 } : { x: 16, y: 16, width: 308, height: 108 }
		}),
		...(promoteZero
			? []
			: [makeCrop(run, { name: 'Warning banner', file: 'shared-1.png', id: 'e4', box: { x: 16, y: 136, width: 308, height: 68 } })])
	]);
	const stages: PlanSections = {
		main: {
			sections: [
				{
					name: 'Device identity card',
					description: promoteZero ? 'Reusable control showing device identity.' : 'Card showing this device.'
				},
				{ name: 'Backup notice', description: 'Notice warning to store backups safely.' },
				{ name: 'Dialog actions', description: 'Export action footer.' }
			]
		},
		shared: {
			components: [
				{
					name: sharedZeroName,
					description: promoteZero ? 'Warning banner.' : 'Reusable device identity card.',
					usedBy: ['VaultBackupDialog'],
					decision: 'new',
					library: ''
				},
				...(promoteZero
					? []
					: [
							{
								name: 'Warning banner',
								description: 'Warning notice banner.',
								usedBy: ['VaultBackupDialog'],
								decision: 'new' as const,
								library: ''
							}
						])
			]
		}
	};
	const review: Review = {
		pictures: crops.map((c) => c.picture),
		visual: crops.map((c) => c.visual)
	};
	return { run, stages, review };
}

async function runCheck(run: string, stages: PlanSections, review: Review) {
	const result = designResult(
		'VaultBackupDialog',
		{ revision: 'rev', approvalItem: 'item', artboards: [{ path: 'a.html', blob: 'b' }], library: [], manifest: {} } as never,
		{
			data: { data: [] },
			main: stages.main,
			shared: stages.shared,
			crops: review.pictures,
			steps: [
				{ stage: 'data', costUsd: 0, minutes: 0 },
				{ stage: 'main', costUsd: 0, minutes: 0 },
				{ stage: 'shared', costUsd: 0, minutes: 0 }
			]
		} as never,
		'run'
	);
	const files = [
		...result.main.map((m) => m.image),
		...result.shared.map((s) => s.image)
	];
	const tableText = ['Non-visual modules', ...files.map((f) => `/${f})`)].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	return { result, checked: await checkDesignPlan(run, result, tableText, review.visual) };
}

describe('4817f3 dropped main-0/main-1 keep main-2.png and plan.pictures in 1:1 sync', () => {
	test('dropping duplicate main-0 and main-1 (even when main-0 shares a name with shared-0) keeps main-2.png and shared-0.png in 1:1 sync', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-dup-name', 'Device identity card', false);
			const cleanup = separateMainAndSharedParts(dialogElements, stages, review, 'VaultBackupDialog');
			for (const file of cleanup.removeFiles) await rm(join(run, file), { force: true });

			expect(cleanup.removeFiles).toEqual(['main-0.png', 'main-1.png']);
			expect(stages.main.sections.map((s) => s.name)).toEqual(['Dialog actions']);
			expect(review.pictures.map((p) => p.file)).toEqual([
				'artboard-0.png',
				'main-2.png',
				'shared-0.png',
				'shared-1.png'
			]);
			const { checked } = await runCheck(run, stages, review);
			expect(checked.passed).toBe(true);
		}));

	test('promoting main-0 and dropping main-1 leaves main-2.png in main and aligns review.pictures/visual to [board, ...main, ...shared] order', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-promote-and-drop', 'Warning banner', true);
			const cleanup = separateMainAndSharedParts(dialogElements, stages, review, 'VaultBackupDialog');
			for (const mv of cleanup.renameFiles) await rename(join(run, mv.from), join(run, mv.to));
			for (const file of cleanup.removeFiles) await rm(join(run, file), { force: true });

			expect(stages.main.sections.map((s) => s.name)).toEqual(['Dialog actions']);
			expect(review.pictures.map((p) => p.file)).toEqual([
				'artboard-0.png',
				'main-2.png',
				'shared-0.png',
				'shared-1.png'
			]);
			expect(review.visual.map((v) => v.image)).toEqual([
				'artboard-0.png',
				'main-2.png',
				'shared-0.png',
				'shared-1.png'
			]);
			const { checked } = await runCheck(run, stages, review);
			expect(checked.passed).toBe(true);
		}));

	test('applyPlannedSharedMatches does not rename a shared part to collide with a layout or page picture name', () => {
		const stages: PlanSections = {
			main: { sections: [{ name: 'Dialog actions', description: 'Footer actions.' }] },
			shared: {
				components: [
					{
						name: 'Backup frame',
						description: 'Dialog frame showing title and close button.',
						usedBy: ['VaultBackupDialog'],
						decision: 'new',
						library: ''
					}
				]
			}
		};
		const review = {
			pictures: [
				{ name: 'VaultBackupDialog', file: 'artboard-0.png' },
				{ name: 'DialogFrame', file: 'layout-0.png' },
				{ name: 'Dialog actions', file: 'main-2.png' },
				{ name: 'Backup frame', file: 'shared-0.png' }
			],
			visual: [
				{ name: 'VaultBackupDialog', image: 'artboard-0.png' },
				{ name: 'DialogFrame', image: 'layout-0.png' },
				{ name: 'Dialog actions', image: 'main-2.png' },
				{ name: 'Backup frame', image: 'shared-0.png' }
			]
		};
		applyPlannedSharedMatches(stages, review, [
			{ name: 'DialogFrame', component: 'DialogFrame', owner: 'OtherDialog', description: 'Dialog frame with title and close button.', children: ['title', 'button'] }
		]);
		expect(stages.shared.components[0].name).toBe('Backup frame');
		expect(new Set(review.pictures.map((p) => p.name)).size).toBe(review.pictures.length);
	});

	test('checkDesignPlan still rejects genuinely missing, orphaned, or duplicate pictures', () =>
		withTempRepo(async ({ root }) => {
			const { run, stages, review } = await setupDroppedMainFixture(root, 'run-guards', 'Other card', false);
			// Orphaned main-0/main-1 still in review.pictures when stages.main.sections only has main-2
			stages.main.sections = [stages.main.sections[2]];
			await expect(runCheck(run, stages, review)).rejects.toThrow('A visual row lacks a unique picture.');

			// Genuinely missing picture (row image missing)
			review.pictures = review.pictures.filter((p) => !['main-0.png', 'main-1.png', 'main-2.png'].includes(p.file));
			review.visual = review.visual.filter((v) => !['main-0.png', 'main-1.png', 'main-2.png'].includes(v.image));
			await expect(runCheck(run, stages, review)).rejects.toThrow('A visual row lacks a unique picture.');

			// Duplicate picture shared by two rows
			const dupPlan = {
				pictures: [review.pictures[0], review.pictures[1]],
				main: [
					{ name: 'VaultBackupDialog', image: 'artboard-0.png' },
					{ name: 'Dialog actions', image: 'artboard-0.png' }
				],
				shared: [],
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
			await expect(
				checkDesignPlan(run, dupPlan, 'Non-visual modules\n/artboard-0.png)', [review.visual[0], review.visual[1]])
			).rejects.toThrow('A visual row lacks a unique picture.');
		}));
});

import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkDesignPlan } from '../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Elements } from '../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { DesignPicture } from '../../src/commands/development-tooling/build-command/designPlanPictures';
import { designResult } from '../../src/commands/development-tooling/build-command/generateDesignPlan';
import type { PlanSections, Review } from '../../src/commands/development-tooling/build-command/splitPlanParts.types';

function tinyPng(width: number, height: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(width, 16);
	buf.writeUInt32BE(height, 20);
	return buf;
}

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

export const dialogElements: Elements = [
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
): Promise<{ picture: DesignPicture; visual: Review['visual'][number] }> {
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
			separate: false,
			verdict: 'OK',
			problem: 'none',
			model: 'code',
			reason: 'ok',
			priorFailures: [],
			retries: []
		}
	};
}

function buildStages(sharedZeroName: string, promoteZero: boolean): PlanSections {
	return {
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
					: [{ name: 'Warning banner', description: 'Warning notice banner.', usedBy: ['VaultBackupDialog'], decision: 'new' as const, library: '' }])
			]
		}
	};
}

export async function setupDroppedMainFixture(
	root: string,
	name: string,
	sharedZeroName: string,
	promoteZero: boolean
) {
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
	return {
		run,
		stages: buildStages(sharedZeroName, promoteZero),
		review: { pictures: crops.map((c) => c.picture), visual: crops.map((c) => c.visual) }
	};
}

export async function runDroppedMainCheck(run: string, stages: PlanSections, review: Review) {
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
	const files = [...result.main.map((m) => m.image), ...result.shared.map((s) => s.image)];
	const tableText = ['Non-visual modules', ...files.map((f) => `/${f})`)].join('\n');
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	return { result, checked: await checkDesignPlan(run, result, tableText, review.visual) };
}

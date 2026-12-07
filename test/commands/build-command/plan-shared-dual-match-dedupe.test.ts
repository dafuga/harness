import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { checkDesignPlan } from '../../../src/commands/development-tooling/build-command/checkDesignPlan';
import type { Visual } from '../../../src/commands/development-tooling/build-command/checkDesignPlan.types';
import { dedupeSharedReuseEntries } from '../../../src/commands/development-tooling/build-command/dedupeSharedReuse';
import type { Elements } from '../../../src/commands/development-tooling/build-command/designCropCandidates.types';
import type { SharedPart } from '../../../src/commands/development-tooling/build-command/settleSharedParts.types';
import type {
	PlanSections,
	Review
} from '../../../src/commands/development-tooling/build-command/splitPlanParts.types';
import { withTempRepo } from '../../support/temporary';

const sha = (buf: Buffer) => createHash('sha256').update(buf).digest('hex');

function tinyPng(w: number, h: number): Buffer {
	const buf = Buffer.alloc(24);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
	buf.writeUInt32BE(w, 16);
	buf.writeUInt32BE(h, 20);
	return buf;
}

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

/** HubComputerDetailDialog (wb684m): DetailRow + LabelValuePair both cropping the same RAM metric row. */
const computerRowElements: Elements = [
	el(['e1', '-', 'section', [400, 120, 640, 500], { role: 'dialog', painted: true }]),
	el(['e10', 'e1', 'div', [420, 280, 600, 160], { painted: true }]),
	el(['e20', 'e10', 'div', [423, 300, 560, 36], { painted: true }]),
	el(['e21', 'e20', 'span', [423, 308, 40, 20], { text: 'RAM' }]),
	el(['e22', 'e20', 'span', [820, 308, 163, 20], { text: '4.2 GB free of 32 GB' }]),
	el(['e23', 'e10', 'div', [423, 344, 560, 36], { painted: true }]),
	el(['e24', 'e23', 'span', [423, 352, 40, 20], { text: 'Disk' }])
];

type RowSpec = [string, string, string[], string, Rect, string?];

function makeReview(rows: RowSpec[]): Review {
	const bytes = Buffer.alloc(0);
	const ok = {
		verdict: 'OK',
		reason: 'ok',
		separate: false,
		problem: 'none' as const,
		priorFailures: [],
		retries: []
	};
	return {
		pictures: rows.map(([name, file, , , [x, y, width, height], digest]) => ({
			name,
			file,
			x,
			y,
			width,
			height,
			sha256: digest ?? file,
			bytes
		})),
		visual: rows.map(([name, image, elementIds, model, , digest]) => ({
			name,
			image,
			sha256: digest ?? image,
			elementIds,
			model,
			...ok
		}))
	};
}

const part = (
	name: string,
	library: string,
	usedBy: string[],
	extra?: Partial<SharedPart>
): SharedPart => ({
	name,
	description: `${name} component.`,
	usedBy,
	decision: library ? 'reuse' : 'new',
	library,
	...extra
});

const makeStages = (components: SharedPart[]): PlanSections => ({
	main: { sections: [{ name: 'Capacity status', description: 'Capacity card.' }] },
	shared: { components }
});

test('wb684m: dedupeSharedReuseEntries merges dual-match shared parts on same element IDs/box, preferring reuse match', () => {
	const stages = makeStages([
		part('LabelValuePair', 'LabelValuePair', ['Capacity status'], {
			decision: 'adapt',
			description: 'Displays RAM metric.'
		}),
		part('DetailRow', 'DetailRow', ['Resource usage'], {
			decision: 'reuse',
			description: 'Key-value detail row.'
		}),
		part('CustomCaller', '', ['LabelValuePair'])
	]);
	const review = makeReview([
		['HubComputerDetailDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900]],
		['LabelValuePair', 'shared-0.png', ['e20'], 'claude-haiku-5-5', [423, 300, 560, 36]],
		['DetailRow', 'shared-1.png', ['e20'], 'claude-haiku-5-5', [423, 300, 560, 36]],
		['CustomCaller', 'shared-2.png', ['e23'], 'claude-haiku-5-5', [423, 344, 560, 36]]
	]);
	expect(dedupeSharedReuseEntries(computerRowElements, stages, review)).toEqual(['shared-0.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['DetailRow', 'CustomCaller']);
	expect(stages.shared.components[0]).toMatchObject({
		name: 'DetailRow',
		decision: 'reuse',
		library: 'DetailRow',
		usedBy: ['Resource usage', 'Capacity status'],
		description: 'Key-value detail row. Displays RAM metric.'
	});
	expect(stages.shared.components[1].usedBy).toEqual(['DetailRow']);
	expect(review.pictures.map((p) => p.file)).not.toContain('shared-0.png');
	expect(review.visual.map((v) => v.image)).not.toContain('shared-0.png');
});

test('wb684m / y4kq5n: dedupeSharedReuseEntries merges dual-match shared parts and collapses CardFrame into new card', () => {
	const stages = makeStages([
		part('DetailRow', 'DetailRow', ['Capacity status'], {
			decision: 'reuse',
			description: 'Key-value detail row.'
		}),
		part('LabelValuePair', 'LabelValuePair', ['Resource usage'], {
			decision: 'reuse',
			description: 'Metric label-value row.'
		}),
		part('CardFrame', 'CardFrame', ['StatCard'], {
			decision: 'reuse',
			description: 'Card border frame.'
		}),
		part('StatCard', '', ['Capacity status'], {
			decision: 'new',
			description: 'Summary stat card.'
		})
	]);
	const review = makeReview([
		['HubComputerDetailDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900]],
		['DetailRow', 'shared-0.png', ['e20'], 'claude-haiku-5-5', [423, 300, 560, 36]],
		['LabelValuePair', 'shared-1.png', ['e21', 'e22'], 'claude-haiku-5-5', [423, 300, 560, 36]],
		['CardFrame', 'shared-2.png', ['e10'], 'claude-haiku-5-5', [420, 280, 600, 160]],
		['StatCard', 'shared-3.png', ['e10'], 'claude-haiku-5-5', [420, 280, 600, 160]]
	]);
	expect(dedupeSharedReuseEntries(computerRowElements, stages, review)).toEqual([
		'shared-1.png',
		'shared-2.png'
	]);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['DetailRow', 'StatCard']);
	expect(stages.shared.components[0].usedBy).toEqual(['Capacity status', 'Resource usage']);
	expect(stages.shared.components[1].description).toMatch(/Composes CardFrame/);
});

test('wb684m: checkDesignPlan rejects dual-match shared entries cropping the same element IDs', () =>
	withTempRepo(async ({ root }) => {
		const run = join(root, 'run-dual-match-shared');
		await mkdir(run, { recursive: true });
		const [b, s0] = [tinyPng(1440, 900), tinyPng(565, 44)];
		const s1 = Buffer.concat([tinyPng(565, 44), Buffer.from([1])]);
		await Promise.all([
			writeFile(join(run, 'artboard-0.png'), b),
			writeFile(join(run, 'shared-0.png'), s0),
			writeFile(join(run, 'shared-1.png'), s1),
			writeFile(join(run, 'elements.json'), JSON.stringify(computerRowElements))
		]);
		const tableText = 'Non-visual modules\n/artboard-0.png)\n/shared-0.png)\n/shared-1.png)';
		await writeFile(join(run, 'plan.txt'), tableText + '\n');
		const rev = makeReview([
			['HubComputerDetailDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900], sha(b)],
			['DetailRow', 'shared-0.png', ['e20'], 'claude-haiku-5-5', [422, 296, 565, 44], sha(s0)],
			['LabelValuePair', 'shared-1.png', ['e20'], 'claude-haiku-5-5', [422, 296, 565, 44], sha(s1)]
		]);
		const plan = {
			pictures: rev.pictures,
			main: [{ name: 'HubComputerDetailDialog', image: 'artboard-0.png' }],
			shared: [
				{
					name: 'DetailRow',
					image: 'shared-0.png',
					decision: 'reuse',
					designMatch: 'DetailRow',
					usedBy: ['Capacity status']
				},
				{
					name: 'LabelValuePair',
					image: 'shared-1.png',
					decision: 'reuse',
					designMatch: 'LabelValuePair',
					usedBy: ['Resource usage']
				}
			],
			data: [],
			generation: {
				steps: ['data', 'main', 'shared'].map((stage) => ({ stage, costUsd: 0 })),
				costUsd: 0
			}
		};
		await expect(checkDesignPlan(run, plan, tableText, rev.visual as Visual[])).rejects.toThrow(
			/duplicate.*DetailRow|LabelValuePair.*same elements/i
		);
	}));

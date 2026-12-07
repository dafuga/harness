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

/** HubNewReminderDialog (he9hr8, run-OXNYjO): TextInput (e160 wrapper) + TextInput input (e161 inner input). */
const reminderElements: Elements = [
	el(['e152', '-', 'section', [440, 120, 560, 500], { role: 'dialog', painted: true }]),
	el(['e158', 'e152', 'label', [465, 181, 510, 70]]),
	el(['e159', 'e158', 'span', [465, 181, 510, 20], { text: 'Title' }]),
	el(['e160', 'e158', 'span', [465, 206, 510, 45], { painted: true }]),
	el(['e161', 'e160', 'input', [478, 217, 484, 23]]),
	el(['e162', 'e152', 'div', [465, 266, 510, 70]]),
	el(['e163', 'e162', 'label', [465, 266, 249, 70]]),
	el(['e164', 'e163', 'span', [465, 266, 249, 20], { text: 'Date' }]),
	el(['e165', 'e163', 'span', [465, 292, 249, 44], { painted: true }]),
	el(['e166', 'e165', 'input', [478, 302, 197, 24]])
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
	main: { sections: [{ name: 'New reminder form', description: 'Form body.' }] },
	shared: { components }
});

async function writeDuplicateRun(root: string) {
	const run = join(root, 'run-dup-shared-reuse');
	await mkdir(run, { recursive: true });
	const [b, s1, s6] = [tinyPng(1440, 900), tinyPng(518, 53), tinyPng(492, 31)];
	await Promise.all([
		writeFile(join(run, 'artboard-0.png'), b),
		writeFile(join(run, 'shared-1.png'), s1),
		writeFile(join(run, 'shared-6.png'), s6),
		writeFile(join(run, 'elements.json'), JSON.stringify(reminderElements))
	]);
	const tableText = 'Non-visual modules\n/artboard-0.png)\n/shared-1.png)\n/shared-6.png)';
	await writeFile(join(run, 'plan.txt'), tableText + '\n');
	const rev = makeReview([
		['HubNewReminderDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900], sha(b)],
		['TextInput', 'shared-1.png', ['e160'], 'claude-haiku-5-5', [461, 202, 518, 53], sha(s1)],
		['TextInput input', 'shared-6.png', ['e161'], 'code', [474, 213, 492, 31], sha(s6)]
	]);
	const steps = ['data', 'main', 'shared'].map((stage) => ({ stage, costUsd: 0 }));
	const plan = {
		pictures: rev.pictures,
		main: [{ name: 'HubNewReminderDialog', image: 'artboard-0.png' }],
		shared: [
			{
				name: 'TextInput',
				image: 'shared-1.png',
				decision: 'reuse',
				designMatch: 'TextInput',
				usedBy: ['New reminder form']
			},
			{
				name: 'TextInput input',
				image: 'shared-6.png',
				decision: 'reuse',
				designMatch: 'TextInput',
				usedBy: ['TextInput', 'New reminder form']
			}
		],
		data: [],
		generation: { steps, costUsd: 0 }
	};
	return { run, plan, tableText, visual: rev.visual as Visual[] };
}

test('wh76q8 (run-OXNYjO): checkDesignPlan rejects duplicate shared entries reusing TextInput', () =>
	withTempRepo(async ({ root }) => {
		const { run, plan, tableText, visual } = await writeDuplicateRun(root);
		await expect(checkDesignPlan(run, plan, tableText, visual)).rejects.toThrow(
			/duplicate.*TextInput|reuse.*TextInput/i
		);
	}));

test('wh76q8: dedupeSharedReuseEntries merges TextInput + TextInput input and drops duplicate picture', () => {
	const sizeVar = {
		size: '197x24',
		width: 197,
		height: 24,
		elementId: 'e166',
		usedBy: ['New reminder form']
	};
	const stages = makeStages([
		part('LabeledFormRow', 'LabeledFormRow', ['New reminder form']),
		part('TextInput', 'TextInput', ['New reminder form'], {
			description: 'Single-line text field.'
		}),
		part('TextInput input', 'TextInput', ['TextInput', 'New reminder form'], {
			description: 'The input inside TextInput.',
			sizeVariants: [sizeVar]
		})
	]);
	const review = makeReview([
		['HubNewReminderDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900]],
		['New reminder form', 'main-0.png', ['e158', 'e162'], 'claude-haiku-5-5', [461, 177, 518, 300]],
		['LabeledFormRow', 'shared-0.png', ['e158'], 'claude-haiku-5-5', [461, 177, 518, 78]],
		['TextInput', 'shared-1.png', ['e160'], 'claude-haiku-5-5', [461, 202, 518, 53]],
		['TextInput input', 'shared-6.png', ['e161'], 'code', [474, 213, 492, 31]]
	]);
	expect(dedupeSharedReuseEntries(reminderElements, stages, review)).toEqual(['shared-6.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['LabeledFormRow', 'TextInput']);
	expect(stages.shared.components[1]).toMatchObject({
		usedBy: ['New reminder form'],
		description: 'Single-line text field.',
		sizeVariants: [sizeVar]
	});
	expect(review.pictures.map((p) => p.file)).not.toContain('shared-6.png');
	expect(review.visual.map((v) => v.image)).not.toContain('shared-6.png');
});

test('wh76q8: dedupeSharedReuseEntries prefers outer/library-named part when listed second and merges adapt', () => {
	const styleVar = {
		style: 'border:rgb(178, 184, 191)',
		elementId: 'e165',
		usedBy: ['Date field']
	};
	const stages = makeStages([
		part('TextInput input', 'TextInput', ['Date field'], {
			decision: 'adapt',
			description: 'Supports trailing calendar icon.',
			styleVariants: [styleVar]
		}),
		part('TextInput', 'TextInput', ['New reminder form'], {
			description: 'Single-line text field.'
		}),
		part('CustomNewPart', '', ['TextInput input'])
	]);
	const review = makeReview([
		['HubNewReminderDialog', 'artboard-0.png', [], 'code', [0, 0, 1440, 900]],
		['TextInput input', 'shared-6.png', ['e161'], 'code', [474, 213, 492, 31]],
		['TextInput', 'shared-1.png', ['e160'], 'claude-haiku-5-5', [461, 202, 518, 53]],
		['CustomNewPart', 'shared-7.png', ['e163'], 'claude-haiku-5-5', [461, 266, 249, 70]]
	]);
	expect(dedupeSharedReuseEntries(reminderElements, stages, review)).toEqual(['shared-6.png']);
	expect(stages.shared.components.map((c) => c.name)).toEqual(['TextInput', 'CustomNewPart']);
	expect(stages.shared.components[0]).toMatchObject({
		name: 'TextInput',
		decision: 'adapt',
		usedBy: ['New reminder form', 'Date field'],
		description: 'Single-line text field. Supports trailing calendar icon.',
		styleVariants: [styleVar]
	});
	expect(stages.shared.components[1].usedBy).toEqual(['TextInput']);
});

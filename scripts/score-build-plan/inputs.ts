// @harness-uid u_sxw7bwjvsf
import type { Rect, Page } from './inputs.types';
import { z } from 'zod';
import { modelStep, recordedSteps } from './callReport';

const text = z.string().min(1);
export const rect = z.object({
	x: z.number().finite(),
	y: z.number().finite(),
	width: z.number().finite().positive(),
	height: z.number().finite().positive()
});

const visual = z.object({
	id: text,
	title: text,
	visible: z.boolean(),
	image: text.optional(),
	visualCallers: z.array(text),
	ownership: z.enum(['page-specific', 'shared']).optional(),
	status: z.enum(['existing', 'new']),
	builder: text.nullable(),
	fromPlan: text.optional()
});
const data = z.object({
	id: text,
	name: text,
	description: text,
	usedBy: z.array(text),
	status: z.enum(['build', 'adapt', 'reuse'])
});
const plan = z.object({
	mode: z.literal('plan'),
	name: text,
	target: text,
	artboard: text,
	sourceRevision: text,
	buildRevision: text,
	modules: z.array(visual),
	dataModules: z.array(data)
});
const referenceCrops = z.object({
	artboard: text,
	artboardBlob: text,
	crops: z.record(text, z.object({ rect }))
});
const receipt = z.object({
	proposal: z.unknown().optional(),
	result: plan.extend({
		generation: z.object({
			artboard: text,
			artboardBlob: text,
			steps: z.array(modelStep).optional()
		})
	}),
	crops: z.array(z.object({ id: text, image: text, element: rect }))
});

function unique(ids: string[], kind: string) {
	if (new Set(ids).size !== ids.length) throw new TypeError('Duplicate ' + kind + ' identity');
}

function normalize(
	input: z.infer<typeof plan>,
	artboardBlob: string,
	crop: (id: string, image?: string) => Rect | undefined
): Page {
	unique(
		input.modules.map((m) => m.id),
		'visual module'
	);
	unique(
		input.dataModules.map((m) => m.id),
		'data module'
	);
	const parts = input.modules
		.filter((m) => m.visible)
		.map((m) => ({
			id: m.id,
			name: m.title,
			usedBy: m.visualCallers,
			rect: crop(m.id, m.image),
			status: m.fromPlan
				? 'planned reuse'
				: m.status === 'new'
					? 'build'
					: m.builder
						? 'adapt'
						: 'reuse',
			ownership: m.ownership ?? 'page-specific'
		}));
	return {
		name: input.name,
		target: input.target,
		artboard: input.artboard,
		artboardBlob,
		buildRevision: input.buildRevision,
		sourceRevision: input.sourceRevision,
		parts,
		data: input.dataModules
	};
}

/** Use the archived --plan --json rendering of the handwritten bindings and its paired crop manifest. */
export function readReference(output: unknown, pictures: unknown) {
	const input = plan.extend({ generation: z.never().optional() }).parse(output);
	const manifest = referenceCrops.parse(pictures);
	if (manifest.artboard !== input.artboard)
		throw new TypeError('Reference crop manifest belongs to another artboard');
	return normalize(input, manifest.artboardBlob, (_id, image) =>
		image ? manifest.crops[image]?.rect : undefined
	);
}

/** Read the final plan and its recorded crop coordinates from the same generator run. */
export function readGenerated(output: unknown) {
	const run = receipt.parse(output);
	const { generation } = run.result;
	if (generation.artboard !== run.result.artboard)
		throw new TypeError('Generated plan and crop artboards differ');
	unique(
		run.crops.map((c) => c.id),
		'generated crop'
	);
	const crops = new Map(run.crops.map((c) => [c.id, c]));
	const page = normalize(run.result, generation.artboardBlob, (id, image) => {
		const crop = crops.get(id);
		return crop && crop.image === image ? crop.element : undefined;
	});
	return {
		...page,
		steps: generation.steps
			? recordedSteps(generation.steps, run.proposal, page.parts, page.data)
			: undefined
	};
}

export type { Rect, Row, Page } from './inputs.types';

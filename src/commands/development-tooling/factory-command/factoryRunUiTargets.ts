// @harness-uid u_kw7hf3onif
import { verifiedPageDependency } from './factoryUiPageDependencies';
import { basename } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { partReferenceCropLinkSchema } from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import {
	invalidUiTarget as invalid,
	parseCommittedPlan,
	planSnapshot as snapshot,
	resolveUiTargetFile as resolveFile
} from './factoryRunUiTargetsTree';

const text = z.string().refine((value) => value.trim().length > 0);
const names = z.array(text).refine((values) => new Set(values).size === values.length);
const component = z.object({
	path: text.optional(),
	componentName: text.optional(),
	content: text.optional(),
	description: z.string().optional(),
	sharedDependencies: names.optional(),
	referenceCrops: z.array(partReferenceCropLinkSchema).optional(),
	designMatchTarget: z.number().min(1).max(100).optional()
});
const uiPlan = z.object({
	schemaVersion: z.literal(1),
	item: text.optional(),
	name: text,
	referenceCropsPath: text.optional(),
	referenceCropsSha256: text.optional(),
	parts: names,
	sections: z.array(component.extend({ id: text })),
	shared: z.array(component.extend({ name: text }))
});
const part = z.union([
	text,
	component.extend({ name: text, id: text, part: text, title: text }).partial()
]);
const parts = z.array(part).min(1);
const binding = z.object({
	item: text.regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/),
	buildName: text,
	planPath: text.regex(/^(?!.*(?:^|\/)\.{1,2}\/)(?:[^/\\\0]+\/)*plan\.json$/),
	planSha256: text,
	planCommit: text.regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
	targets: z.array(text).length(1),
	plan: z.object({
		item: text,
		name: text,
		branch: text,
		from: text,
		target: text,
		parts,
		remainingParts: parts.optional(),
		plannedParts: parts.optional(),
		plannedPartNames: names.optional()
	})
});

function catalog(plan: z.infer<typeof uiPlan>) {
	const entries = new Map<string, z.infer<typeof component>>();
	const shared = new Set(plan.shared.map((entry) => entry.name));
	for (const entry of plan.sections) entries.set(entry.id, entry);
	for (const entry of plan.shared) entries.set(entry.name, entry);
	if (entries.size !== plan.sections.length + plan.shared.length) invalid('Ambiguous plan part');
	if (entries.size !== plan.parts.length || plan.parts.some((id) => !entries.has(id)))
		invalid('Incomplete UI plan');
	return { shared, entries };
}

function partName(value: z.infer<typeof part>) {
	if (typeof value === 'string') return value;
	return value.name ?? value.id ?? value.part ?? value.title ?? invalid('Unnamed UI part');
}

function checkIdentity(request: z.infer<typeof binding>, approved: z.infer<typeof uiPlan>) {
	const { plan, buildName, item, planCommit, targets } = request;
	if (
		plan.name !== buildName ||
		approved.name !== buildName ||
		(approved.item !== undefined && approved.item !== item) ||
		item !== plan.item ||
		plan.branch !== 'build/' + item ||
		plan.from !== planCommit ||
		plan.target !== targets[0]
	)
		invalid('Settled build does not match the pinned request');
}

function settled(plan: z.infer<typeof binding>['plan'], allowed: string[]) {
	const selected = plan.remainingParts ?? plan.parts;
	if (!isDeepStrictEqual(selected, plan.parts)) invalid('Inconsistent remaining parts');
	const remaining = selected.map(partName);
	const planned = (plan.plannedParts ?? plan.parts).map(partName);
	if (
		!names.safeParse(remaining).success ||
		!names.safeParse(planned).success ||
		planned.some((name) => !allowed.includes(name)) ||
		remaining.some((name) => !planned.includes(name))
	)
		invalid('Invalid settled parts');
	if (plan.plannedPartNames && !isDeepStrictEqual(plan.plannedPartNames, planned))
		invalid('Inconsistent planned parts');
	return selected;
}

function checkBinding(value: z.infer<typeof part>, row: z.infer<typeof component>) {
	if (typeof value === 'string') return;
	for (const key of [
		'path',
		'componentName',
		'content',
		'sharedDependencies',
		'referenceCrops'
	] as const) {
		if (value[key] !== undefined && !isDeepStrictEqual(value[key], row[key]))
			invalid('Part differs from the committed plan');
	}
}

function validateSharedDeps(
	deps: string[],
	partKey: string,
	ctx: { files: Map<string, string>; planSha256: string; shared: Set<string> }
) {
	const ok = (name: string) =>
		name !== partKey &&
		(ctx.shared.has(name) || verifiedPageDependency(ctx.files, ctx.planSha256, partKey, name));
	if (deps.some((name) => !ok(name))) invalid('Unknown shared dependency');
}

function buildPreparedRow(
	ctx: {
		root: string;
		files: Map<string, string>;
		request: z.infer<typeof binding>;
		shared: Set<string>;
		entries: Map<string, z.infer<typeof component>>;
	},
	value: z.infer<typeof part>
) {
	const partKey = partName(value);
	const entry = ctx.entries.get(partKey);
	if (!entry) invalid('Missing component definition');
	const componentName =
		entry.componentName ?? (entry.path ? basename(entry.path, '.svelte') : partKey);
	const path = resolveFile(ctx.root, ctx.files, componentName, entry.path);
	const content = entry.content ?? entry.description;
	if (!content?.trim()) invalid('Missing component content');
	const sharedDependencies = entry.sharedDependencies ?? [];
	validateSharedDeps(sharedDependencies, partKey, {
		files: ctx.files,
		planSha256: ctx.request.planSha256,
		shared: ctx.shared
	});
	const crops = entry.referenceCrops?.length ? { referenceCrops: entry.referenceCrops } : {};
	const matchTarget =
		entry.designMatchTarget !== undefined ? { designMatchTarget: entry.designMatchTarget } : {};
	const row = {
		part: partKey,
		target: path,
		path,
		componentName,
		content,
		sharedDependencies,
		...crops,
		...matchTarget
	};
	checkBinding(value, row);
	return { ...row, planSha256: ctx.request.planSha256 };
}

/** Prepare only the remaining files and their review criteria. Approval belongs to the caller. */
export function prepareUiTargets(root: string, req: Record<string, unknown>) {
	const parsed = binding.safeParse(req);
	if (!parsed.success) invalid('Missing UI target or plan binding');
	const request = parsed.data;
	const { files, bytes } = snapshot(root, request);
	const approved = parseCommittedPlan(bytes, req.approvedPlan, uiPlan);
	checkIdentity(request, approved);
	const { shared, entries } = catalog(approved);
	const prepared = settled(request.plan, approved.parts).map((value) =>
		buildPreparedRow({ root, files, request, shared, entries }, value)
	);
	const target = request.targets[0];
	if (
		!['page', 'component', 'feature'].includes(target) &&
		prepared.some((row) => row.path !== target)
	)
		invalid('Target is outside the settled build');
	const judgeRows = prepared.map((row) => ({ ...row, status: 'pending-review' }));
	return { ok: true, prepared, judgeRows };
}

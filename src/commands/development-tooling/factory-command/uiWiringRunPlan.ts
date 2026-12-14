import { z } from 'zod';
import type { FactoryStepFn } from './factoryBuild.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { widgetStateIssues } from './uiLayoutBoundary';
import {
	bindingOwnerContainmentIssues,
	boundElementDataIssues,
	pageOwnDataPropIssues
} from './uiWiringBoundElement';
import { captureAnnotatedViews } from './uiWiringCapture';
import { withArtboardData } from './uiWiringDataFields';
import { designFramingIssues, resolveUiWiringDesign } from './uiWiringDesign';
import { designCoverageIssues } from './uiWiringDesignCoverage';
import { headerDuplicateFieldIssues } from './uiWiringHeaderDuplicates';
import { planningInventory } from './uiWiringInventory';
import { planLocalToggleAndFontIssues } from './uiWiringLocalToggleFont';
import { mergeInferredProposal } from './uiWiringManifest';
import { planUi, wiring } from './uiWiringPlan';
import { fixtureRowShapeIssues } from './uiWiringPropShapes';
import { inferWithFixtures, instruction, resolveFinalPaths } from './uiWiringRunPrompts';
import { wiringText } from './uiWiringSheet';
import { deriveComponentSlotMaps, slotMapIssues } from './uiWiringSlotMap';
import { stateFixtureIssues } from './uiWiringStateFixtures';
import { plannedFixtureTargets } from './uiWiringStateFixturesValue';
import { resolvePlanModel } from './uiWiringViews';

const infer = 'infer-data output: non-visual data and behaviour needs';
const write = 'filesystem.write-plan';
export const recordSchema = z.record(z.string(), z.unknown());
export const isStrictHub = (target: string) => /^(Hub|Project)/.test(target);
const targetName = (input: Record<string, unknown>) =>
	String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');

export function promptModel(deps: unknown, extra: string, effort?: string) {
	const host = recordSchema.parse(deps);
	const model = host.model as FactoryStepFn;
	return {
		...host,
		model: (req: Record<string, unknown>) =>
			model({
				...req,
				...(effort ? { effort } : {}),
				systemPrompt: [req.systemPrompt, 'Apply this UI ownership contract even when examples differ.', extra]
					.filter(Boolean)
					.join('\n')
			})
	};
}

export function repairBudget(cfg: FactoryRunConfig): number {
	const subscription = cfg.modelLadder?.every((r) => ['muse-ember-1.1', 'gemini-4-hydrogen'].includes(r.model));
	return !cfg.mock && subscription && cfg.modelLadder?.length ? 2 : 0;
}

export function isDraftPlan(input: Record<string, unknown>, plan: z.infer<typeof wiring>): boolean {
	const hasUnbuiltOp = plan.bindings.some(
		(b) => b.factory !== 'ui-local' && b.factory !== 'route' && b.moduleSha256 === null
	);
	return Boolean(
		input.planPath &&
			input.approvedPlan &&
			hasUnbuiltOp &&
			plan.bindings.every((b) => b.moduleSha256 === null)
	);
}

function inferred(value: unknown) {
	if (typeof value !== 'string') return recordSchema.safeParse(value).data;
	try {
		return recordSchema.safeParse(JSON.parse(value)).data;
	} catch {
		return undefined;
	}
}

function decorate(plan: z.infer<typeof wiring>, path: unknown, content: unknown) {
	if (typeof path !== 'string' || typeof content !== 'string') return content;
	if (/(?:^|\/)plan\.(txt|md)$/.test(path)) return content + '\n' + wiringText(plan);
	if (/(?:^|\/)plan\.json$/.test(path))
		return JSON.stringify({ ...recordSchema.parse(JSON.parse(content)), uiWiring: plan }, null, 2);
	return content;
}

function planWriter(deps: unknown, plan: z.infer<typeof wiring>) {
	const host = recordSchema.parse(deps);
	const writer = host[write] as (action: string, req: Record<string, unknown>) => Promise<unknown>;
	const wrapped = (action: string, req: Record<string, unknown>) =>
		writer(action, { ...req, content: decorate(plan, req.path, req.content) });
	return { ...host, [write]: Object.assign(wrapped, writer) };
}

function inferredWiring(value: unknown) {
	const rec = inferred(value);
	if (!rec) return undefined;
	return rec.uiWiring ?? recordSchema.safeParse(rec.dataNeeds).data?.uiWiring;
}

function wiringProposalInput(input: Record<string, unknown>, target: string) {
	if (!isStrictHub(target)) return input;
	const { 'plan-sections output': _sections, 'plan-shared output': _shared, ...rest } = input;
	return rest;
}

export function resolveWiring(root: string, rawInput: Record<string, unknown>, inferredOverride?: unknown) {
	const input = withArtboardData(root, rawInput);
	const target = targetName(input);
	const proposal =
		inferredOverride === undefined && input.uiWiring
			? input.uiWiring
			: mergeInferredProposal(
					root,
					wiringProposalInput(input, target),
					inferredOverride === undefined ? inferredWiring(input[infer]) : inferredOverride
				);
	const plan = planUi(root, target, planningInventory(input), proposal);
	plan.issues.push(...widgetStateIssues(target, plan.states), ...fixtureRowShapeIssues(root, plan));
	return { input, target, plan };
}

function assertStateFixtures(cfg: FactoryRunConfig, root: string, target: string, base: z.infer<typeof wiring>) {
	if (cfg.mock || !isStrictHub(target)) return;
	const errors = [...widgetStateIssues(target, base.states), ...stateFixtureIssues(base), ...fixtureRowShapeIssues(root, base)];
	if (errors.length) {
		throw Object.assign(new Error(errors.slice(0, 8).join(' / ')), { code: 'E_CHECK_FAILED' });
	}
}

async function resolvePlan(
	ctx: { root: string; cfg: FactoryRunConfig; run: FactoryRunContext; model?: string },
	rawInput: Record<string, unknown>
) {
	const { input, target, plan } = resolveWiring(ctx.root, rawInput);
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const base = wiring.parse({ ...plan, kind, model: resolvePlanModel(ctx.cfg, ctx.run, input, ctx.model) });
	assertStateFixtures(ctx.cfg, ctx.root, target, base);
	const captured = await captureAnnotatedViews(ctx.root, input, base);
	const design = resolveUiWiringDesign(ctx.root, input, target);
	const slotMaps = deriveComponentSlotMaps(target, design, base.bindings);
	const extraIssues = [
		...designFramingIssues(target, kind, design),
		...designCoverageIssues(target, kind, design, base.bindings),
		...planLocalToggleAndFontIssues({ bindings: base.bindings, design }),
		...boundElementDataIssues(captured.views),
		...pageOwnDataPropIssues(target, kind, base.bindings),
		...bindingOwnerContainmentIssues(target, kind, design, base.bindings),
		...headerDuplicateFieldIssues(target, kind, design),
		...slotMapIssues(slotMaps, design, base.states, ctx.root)
	];
	return wiring.parse({
		...base,
		...(extraIssues.length ? { issues: [...base.issues, ...extraIssues] } : {}),
		...(design.length ? { design } : {}),
		...(slotMaps.length ? { slotMaps } : {}),
		...(captured.views.length ? { views: captured.views } : {}),
		...(captured.stateThumbnails.length ? { stateThumbnails: captured.stateThumbnails } : {})
	});
}

export async function saveWiringPlan(
	ctx: { root: string; cfg: FactoryRunConfig; run: FactoryRunContext; model?: string },
	fn: FactoryStepFn,
	input: Record<string, unknown>,
	deps: unknown
) {
	const plan = await resolvePlan(ctx, input);
	const result = recordSchema.parse(await fn(input, planWriter(deps, plan)));
	for (const key of ['plan.md', 'plan.txt', 'plan.json'])
		if (key in result) result[key] = decorate(plan, key, result[key]);
	if (!('plan.json' in result))
		result['plan.json'] = JSON.stringify({ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan }, null, 2);
	return { plan, result: { ...result, uiWiring: plan } };
}

export function inferStep(root: string, cfg: FactoryRunConfig, fn: FactoryStepFn): FactoryStepFn {
	return (input, deps) => {
		const baseline = resolveWiring(root, input, {});
		const allowedPaths = resolveFinalPaths(root, baseline.target, baseline.plan.bindings);
		const pinnedTargets = plannedFixtureTargets(baseline.plan);
		return inferWithFixtures(
			instruction(root, input, baseline.plan.bindings),
			async (text) => recordSchema.parse(await fn(input, promptModel(deps, text))),
			(result) => ({
				...resolveWiring(root, input, inferredWiring(result[infer])).plan,
				allowedPaths,
				pinnedTargets,
				pinnedBindings: baseline.plan.bindings
			}),
			isStrictHub(baseline.target) ? repairBudget(cfg) : 0
		);
	};
}

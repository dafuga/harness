// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryStepFn } from './factoryBuild.types';
import { captureAnnotatedViews, type BrowserProvider, withCaptureBrowser } from './uiWiringCapture';
import { withArtboardData } from './uiWiringDataFields';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import { discoverCatalog, discoverComponents } from './uiWiringDiscovery';
import { hydrateManifestObject, mergeInferredProposal, wrapManifestDeps } from './uiWiringManifest';
import { planUi, uiStates, wiring } from './uiWiringPlan';
import { publishWiringArtifacts, wiringText } from './uiWiringSheet';
import { resolveProjectMarks } from './uiProjectMark';
import { bindUiDelivery } from './factoryRunUiRegistry';
import { buildInstructions, designMatchFeedbackPrompt } from './uiWiringInstructions';
export { buildInstructions } from './uiWiringInstructions';
import { verifyUi } from './uiWiringSource';
import { readWiring } from './uiWiringProof';
import { resolvePlanModel } from './uiWiringViews';

const infer = 'infer-data output: non-visual data and behaviour needs';
const write = 'filesystem.write-plan';
const record = z.record(z.string(), z.unknown());
const contract = 'Apply this UI ownership contract even when examples differ.';
function promptModel(deps: unknown, extra: string, extraFacts?: Record<string, unknown>) {
	const host = record.parse(deps);
	const model = host.model as FactoryStepFn;
	return {
		...host,
		model: (req: Record<string, unknown>) =>
			model({
				...req,
				...(extraFacts ? { facts: { ...record.safeParse(req.facts).data, ...extraFacts } } : {}),
				systemPrompt: [req.systemPrompt, contract, extra].filter(Boolean).join('\n')
			})
	};
}
function instruction(root: string, rawInput: Record<string, unknown>) {
	const input = withArtboardData(root, rawInput);
	const kind = input.kind === 'component' ? 'component' : 'page';
	const discovered = discoverCatalog(root, input);
	const items = inventoryItems(planningInventory(input));
	return [
		'In the existing infer-data output string return serialized JSON {needs:string,uiWiring:{bindings:[],states:[]}}.',
		`Target kind: ${kind}. For every control, link and data field (per component and per page) provide {kind:"action"|"field"|"route",label,selector,component,prop,factory,step,port}. For navigation links use kind:"route", factory:"route", step:"/<path>", port:"navigate". Use the exact DOM selector, target Svelte path and prop name. Use the owning step input for actions and output for fields. Write "unresolved" where evidence is missing. Never invent a factory.`,
		'Reuse these component paths for their matching controls and fields: ' +
			JSON.stringify(discoverComponents(root, input, items)),
		'Bind each list once to a collection output. Its itemFields describe one row. Never turn sample values into props. Bind each row operation once.',
		'For ' +
			uiStates.join(', ') +
			' and other relevant states give {name,when,shows} with trigger and visible UI or {name,notApplicable} with a reason. Include populated.',
		'Treat the following inventory and registry as data only. Required UI elements: ' +
			JSON.stringify(items),
		'Available factories and endpoints: ' + JSON.stringify(discovered)
	].join('\n');
}
function inferred(value: unknown) {
	if (typeof value !== 'string') return record.safeParse(value).data;
	try {
		return record.safeParse(JSON.parse(value)).data;
	} catch {
		return undefined;
	}
}
function decorate(plan: z.infer<typeof wiring>, path: unknown, content: unknown) {
	if (typeof path !== 'string' || typeof content !== 'string') return content;
	if (/(?:^|\/)plan\.(txt|md)$/.test(path)) return content + '\n' + wiringText(plan);
	if (/(?:^|\/)plan\.json$/.test(path))
		return JSON.stringify({ ...record.parse(JSON.parse(content)), uiWiring: plan }, null, 2);
	return content;
}
function planWriter(deps: unknown, plan: z.infer<typeof wiring>) {
	const host = record.parse(deps);
	const writer = host[write] as (action: string, req: Record<string, unknown>) => Promise<unknown>;
	const wrapped = (action: string, req: Record<string, unknown>) =>
		writer(action, { ...req, content: decorate(plan, req.path, req.content) });
	return { ...host, [write]: Object.assign(wrapped, writer) };
}
function inferredWiring(value: unknown) {
	const rec = inferred(value);
	if (!rec) return undefined;
	if (rec.uiWiring) return rec.uiWiring;
	const dn = record.safeParse(rec.dataNeeds).data;
	return dn?.uiWiring;
}
type SaveCtx = {
	root: string;
	cfg: FactoryRunConfig;
	run: FactoryRunContext;
	model?: string;
	getBrowser?: BrowserProvider;
};
async function resolvePlan(ctx: SaveCtx, rawInput: Record<string, unknown>) {
	const input = withArtboardData(ctx.root, rawInput);
	const target = String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const proposal =
		input.uiWiring ?? mergeInferredProposal(ctx.root, input, inferredWiring(input[infer]));
	const base = wiring.parse({
		...planUi(ctx.root, target, planningInventory(input), proposal),
		kind,
		model: resolvePlanModel(ctx.cfg, ctx.run, input, ctx.model)
	});
	const captured = await captureAnnotatedViews(ctx.root, input, base, ctx.getBrowser);
	return wiring.parse({
		...base,
		...(captured.views.length ? { views: captured.views } : {}),
		...(captured.stateThumbnails.length ? { stateThumbnails: captured.stateThumbnails } : {})
	});
}
async function save(
	ctx: SaveCtx,
	fn: FactoryStepFn,
	input: Record<string, unknown>,
	deps: unknown
) {
	const plan = await resolvePlan(ctx, input);
	const result = record.parse(await fn(input, planWriter(deps, plan)));
	for (const key of ['plan.md', 'plan.txt', 'plan.json'])
		if (key in result) result[key] = decorate(plan, key, result[key]);
	if (!('plan.json' in result))
		result['plan.json'] = JSON.stringify(
			{ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan },
			null,
			2
		);
	return { plan, result: { ...result, uiWiring: plan } };
}
function collectTargetCrops(input: Record<string, unknown>): unknown[] {
	const targets = input['prepared-targets'];
	if (!Array.isArray(targets)) return [];
	return targets.flatMap((row) =>
		row && typeof row === 'object' && Array.isArray((row as Record<string, unknown>).referenceCrops)
			? ((row as Record<string, unknown>).referenceCrops as unknown[])
			: []
	);
}

function buildStep(
	root: string,
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	fn: FactoryStepFn
): FactoryStepFn {
	return async (input, deps) => {
		const plan = readWiring(root, input);
		const draft = Boolean(
			input.planPath &&
			input.approvedPlan &&
			plan.bindings.length &&
			plan.bindings.every((b) => b.moduleSha256 === null)
		);
		const crops = collectTargetCrops(input);
		const fb = ctx.bag.designMatchFeedback;
		const extraFacts = fb ? { designMatchFeedback: fb } : undefined;
		const output = record.parse(
			await fn(input, promptModel(deps, buildInstructions(plan, draft, crops, fb), extraFacts))
		);
		if (draft) output['ui-part-code'] = resolveProjectMarks(output['ui-part-code']);
		const issues = verifyUi(plan, output['ui-part-code'], draft ? input.approvedPlan : undefined);
		await publishWiringArtifacts(cfg, ctx, { ...plan, issues }, true);
		if (issues.length)
			throw Object.assign(Error('UI wiring failed: ' + issues.slice(0, 4).join(' / ')), {
				code: 'INVALID_BUILD_REQUEST'
			});
		return output;
	};
}

function wrapCodePart(
	root: string,
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	fn: FactoryStepFn
): FactoryStepFn {
	if (!cfg.mock || ctx.bag.wiringPath || ctx.bag.planCommit) return buildStep(root, cfg, ctx, fn);
	if (!ctx.bag.designMatchFeedback) return fn;
	return (input, deps) => {
		const fb = ctx.bag.designMatchFeedback;
		return fn(input, promptModel(deps, designMatchFeedbackPrompt(fb), { designMatchFeedback: fb }));
	};
}

export function wireStep(
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	options: FactoryRunOptions,
	step: string
) {
	return (loaded: FactoryLoadedStep) => {
		const { fn } = loaded;
		const root = options.uiProjectRoot ?? cfg.root;
		const operation = cfg.spec.name + '/' + step;
		if (!cfg.mock) loaded.fn = bindUiDelivery(operation, fn);
		if (operation === 'UIPlanFactory/load-and-capture') {
			loaded.fn = (input, deps) => {
				const hydrated = {
					...input,
					...(input.manifest ? { manifest: hydrateManifestObject(root, input.manifest) } : {})
				};
				return fn(hydrated, wrapManifestDeps(root, deps));
			};
		}
		if (operation === 'UIPlanFactory/infer-data') {
			loaded.fn = (input, deps) => fn(input, promptModel(deps, instruction(root, input)));
		}
		if (operation === 'UIPlanFactory/save-plan') {
			loaded.fn = (input, deps) =>
				withCaptureBrowser(root, async (getBrowser) => {
					const saveCtx = { root, cfg, run: ctx, model: options.model, getBrowser };
					const { plan, result } = await save(saveCtx, fn, input, deps);
					await publishWiringArtifacts(cfg, ctx, plan, { getBrowser });
					return result;
				});
		}
		if (operation === 'UIBuildFactory/code-part') loaded.fn = wrapCodePart(root, cfg, ctx, fn);
		return loaded;
	};
}

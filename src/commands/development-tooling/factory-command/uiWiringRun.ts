// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryStepFn } from './factoryBuild.types';
import { captureAnnotatedViews } from './uiWiringCapture';
import {widgetStateIssues} from './uiLayoutBoundary';
import { withArtboardData } from './uiWiringDataFields';
import { planningInventory } from './uiWiringInventory';
import { hydrateManifestObject, mergeInferredProposal, wrapManifestDeps } from './uiWiringManifest';
import { planUi, wiring } from './uiWiringPlan';
import { publishWiringArtifacts, wiringText } from './uiWiringSheet';
import { resolveProjectMarks } from './uiProjectMark';
import { verifyUi } from './uiWiringSource';
import { readWiring } from './uiWiringProof';
import { resolvePlanModel } from './uiWiringViews';
import { repairUiCode } from './factoryRunUiPrompt';
import { buildVisualRepairPrompt, type UiVisualRepairBrief } from './factoryRunUiRepairLoop';
import { stateFixtureIssues } from './uiWiringStateFixtures';
import { plannedFixtureTargets } from './uiWiringStateFixturesValue';
import { pinnedApiPrompt } from './factoryRunUiApiPrompt';
import { readReusedTargetApis, readUiTargetApis, uiTargetApiIssues } from './factoryRunUiTargetApis';
import { uiModuleCheckIssues, uiTargetFieldIssues } from './moduleUnitTestUiCheck';
import { uiColorTokenIssues } from './uiColorTokenCheck';
import { runPinPreflight } from './uiWiringPinPreflight';
import { verifyReusedUnchanged, type ReusedCatalogComponent } from './factoryRunUiTargets';
import { wireDesignStep } from './uiDesignRun';
import {
	bindingOwnerContainmentIssues,
	boundElementDataIssues,
	pageOwnDataPropIssues
} from './uiWiringBoundElement';
import { headerDuplicateFieldIssues } from './uiWiringHeaderDuplicates';
import { deriveComponentSlotMaps, slotMapIssues } from './uiWiringSlotMap';
import { designFramingIssues, resolveUiWiringDesign } from './uiWiringDesign';
import { designCoverageIssues } from './uiWiringDesignCoverage';
import { planLocalToggleAndFontIssues, uiLocalToggleAndFontIssues } from './uiWiringLocalToggleFont';
import { fixtureRowShapeIssues } from './uiWiringPropShapes';
import { buildInstructions, instruction, inferWithFixtures, resolveFinalPaths } from './uiWiringRunPrompts';
export { buildInstructions } from './uiWiringRunPrompts';

const infer = 'infer-data output: non-visual data and behaviour needs';
const write = 'filesystem.write-plan';
const record = z.record(z.string(), z.unknown());
const isStrictHub = (target: string) => /^(Hub|Project)/.test(target);
const targetName = (input: Record<string, unknown>) =>
	String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');

function promptModel(deps: unknown, extra: string, effort?: string) {
	const host = record.parse(deps);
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
	return rec.uiWiring ?? record.safeParse(rec.dataNeeds).data?.uiWiring;
}
function wiringProposalInput(input: Record<string, unknown>, target: string) {
	if (!isStrictHub(target)) return input;
	const { 'plan-sections output': _sections, 'plan-shared output': _shared, ...rest } = input;
	return rest;
}
function resolveWiring(root: string, rawInput: Record<string, unknown>, inferredOverride?: unknown) {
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
	const plan=planUi(root,target,planningInventory(input),proposal);
 plan.issues.push(...widgetStateIssues(target,plan.states), ...fixtureRowShapeIssues(root, plan));
 return {input,target,plan};
}
function assertStateFixtures(cfg: FactoryRunConfig, root: string, target: string, base: z.infer<typeof wiring>) {
	if (cfg.mock || !isStrictHub(target)) return;
	const errors = [...widgetStateIssues(target,base.states), ...stateFixtureIssues(base), ...fixtureRowShapeIssues(root, base)];
	if (errors.length)
		throw Object.assign(new Error(errors.slice(0, 8).join(' / ')), { code: 'E_CHECK_FAILED' });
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
	const framingIssues = designFramingIssues(target, kind, design);
	const coverageIssues = designCoverageIssues(target, kind, design, base.bindings);
	const fontPlanIssues = planLocalToggleAndFontIssues({ bindings: base.bindings, design });
	const boundIssues = boundElementDataIssues(captured.views);
	const pageDataIssues = pageOwnDataPropIssues(target, kind, base.bindings);
	const ownerIssues = bindingOwnerContainmentIssues(target, kind, design, base.bindings);
	const headerDupIssues = headerDuplicateFieldIssues(target, kind, design);
	const slotMaps = deriveComponentSlotMaps(target, design, base.bindings);
	const slotIssues = slotMapIssues(slotMaps, design, base.states, ctx.root);
	const extraIssues = [...framingIssues, ...coverageIssues, ...fontPlanIssues, ...boundIssues, ...pageDataIssues, ...ownerIssues, ...headerDupIssues, ...slotIssues];
	return wiring.parse({
		...base,
		...(extraIssues.length ? { issues: [...base.issues, ...extraIssues] } : {}),
		...(design.length ? { design } : {}),
		...(slotMaps.length ? { slotMaps } : {}),
		...(captured.views.length ? { views: captured.views } : {}),
		...(captured.stateThumbnails.length ? { stateThumbnails: captured.stateThumbnails } : {})
	});
}
async function save(
	ctx: { root: string; cfg: FactoryRunConfig; run: FactoryRunContext; model?: string },
	fn: FactoryStepFn,
	input: Record<string, unknown>,
	deps: unknown
) {
	const plan = await resolvePlan(ctx, input);
	const result = record.parse(await fn(input, planWriter(deps, plan)));
	for (const key of ['plan.md', 'plan.txt', 'plan.json'])
		if (key in result) result[key] = decorate(plan, key, result[key]);
	if (!('plan.json' in result))
		result['plan.json'] = JSON.stringify({ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan }, null, 2);
	return { plan, result: { ...result, uiWiring: plan } };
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
function saveRejectedAttempt(outDir: string | undefined, attempt: number, rawCode: unknown): void {
	if (!outDir || typeof rawCode !== 'string') return;
	try {
		const parsed = JSON.parse(rawCode) as { files?: Array<{ path?: string; content?: string }> };
		for (const f of parsed.files ?? []) {
			if (typeof f.path !== 'string' || typeof f.content !== 'string') continue;
			const safeRel = f.path.replace(/^\/+/, '').replace(/\.\./g, '_');
			const dest = join(outDir, 'rejected', String(attempt), safeRel);
			mkdirSync(dirname(dest), { recursive: true });
			writeFileSync(dest, f.content, 'utf8');
		}
	} catch {
		// Ignore unparseable partial model output
	}
}

function repairBudget(cfg: FactoryRunConfig): number {
	const subscription = cfg.modelLadder?.every((r) => ['muse-ember-1.1', 'gemini-4-hydrogen'].includes(r.model));
	return !cfg.mock && subscription && cfg.modelLadder?.length ? 2 : 0;
}

function buildStep(root: string, cfg: FactoryRunConfig, ctx: FactoryRunContext, fn: FactoryStepFn): FactoryStepFn {
	return async (input, deps) => {
		const plan = readWiring(root, input);
		const design = plan.design?.length ? plan.design : resolveUiWiringDesign(root, { ...ctx.bag, ...input }, plan.target);
		const promptPlan = design.length && !plan.design?.length ? { ...plan, design } : plan;
		const draft = isDraftPlan(input, plan);
		const reusedList = (
			Array.isArray(ctx.bag.reusedComponents)
				? ctx.bag.reusedComponents
				: Array.isArray(input.reusedComponents)
					? input.reusedComponents
					: []
		) as ReusedCatalogComponent[];
		const reusedPaths = reusedList.length ? new Set(reusedList.map((r) => r.path)) : undefined;
		const pinnedCatalogProps =
			!cfg.mock && typeof input.planCommit === 'string' && Array.isArray(input['prepared-targets'])
				? new Map([
						...readUiTargetApis(root, input.planCommit, input['prepared-targets']).map(
							(api) => [api.path, new Set(api.props.map((p) => p.name))] as const
						),
						...(reusedList.length
							? readReusedTargetApis(
									root,
									input.planCommit,
									reusedList.map((r) => ({
										part: r.part,
										path: r.path,
										target: r.path,
										componentName: r.componentName,
										content: r.part,
										sharedDependencies: [] as string[],
										planSha256:
											(input['prepared-targets'] as Array<{ planSha256?: string }>)[0]?.planSha256 ??
											'0'.repeat(64)
									}))
								).map((api) => [api.path, new Set(api.props.map((p) => p.name))] as const)
							: [])
					])
				: undefined;
		const visualRepair =
			input._uiVisualRepair && typeof input._uiVisualRepair === 'object'
				? (input._uiVisualRepair as UiVisualRepairBrief)
				: undefined;
		if (!cfg.mock && !draft && !visualRepair) {
			const preflight = await runPinPreflight({
				root,
				page: promptPlan.target,
				planCommit: typeof input.planCommit === 'string' ? input.planCommit : undefined,
				planSha256: typeof input.planSha256 === 'string' ? input.planSha256 : undefined,
				approvedPlan: { uiWiring: promptPlan },
				reusedPaths,
				pinnedCatalogProps
			});
			if (!preflight.ok) {
				throw Object.assign(
					new Error(`PLAN_CONTRADICTS_CHECKS: ${preflight.issues.slice(0, 6).join(' / ')}`),
					{ code: 'PLAN_CONTRADICTS_CHECKS', issues: preflight.issues }
				);
			}
		}
		const { output, issues, repairAttempts } = await repairUiCode(
			[
				buildInstructions(promptPlan, draft, root, reusedPaths),
				'Sample text, dates, timestamps, names, and counts shown in the approved design HTML are illustrative only and MUST ALWAYS be bound to their dynamic props/fields — never hardcode design sample dates or names into Svelte markup.',
				'For every parameterized route in the plan (containing :param such as /projects/:id, /projects/:id/parts, /projects/:id/parts/pages/:partid, /tasks/:id, /needs-you/:itemId), NEVER emit a literal ":param" in href; build the href from the fixed route segments with each :param wrapped directly in encodeURIComponent(<row>.<idField>) — NO String(), NO ?? or || fallback (e.g. never String(row.id ?? "") or String(consumer.unitId || "")). Segment mapping: /projects/:id ALWAYS uses encodeURIComponent(projectId) (or encodeURIComponent(project.id) on ProjectDetail / encodeURIComponent(overview.projectId) on ProjectParts — NEVER row.id of a part!); row segments use the real id field from the plan fixture (e.g. consumer.unitId for part.consumers, task.id for task, ask.itemId for asks, row.id for parts).',
				'When a child card component has a bound action in the plan (e.g. openChat on AgentCard/ScheduledCard, review on VaultRequestCard), the parent page MUST declare that action in $props() and pass it to the child (e.g. <AgentCard agent={row} openChat={openChat} />), and the card button MUST invoke it with the record (e.g. onclick={() => openChat(agent)}), never omitting it or falling back to an empty () => {}.',
				'Explorer rules: (1) mark active/aria-current="page" ONLY on the link whose route equals this page own route (on ProjectParts overview, NO tab in nav.ex-tabs is active; at most one active link per nav); (2) on ProjectParts, every section (#pages, #components, #factories) MUST render its own empty sentence ("No pages yet", "No components yet", "No factories yet") when empty; (3) in breadcrumbs, NEVER hardcode "Harness" or "Card" and NEVER render or fall back to projectId as visible text — render {overview?.projectName || "Project"} (or {items[0]?.projectName || "Project"} / {part?.projectName || "Project"}) for the project crumb (keep projectId in href only) and {part?.title ?? part?.name} for the part crumb.',
				'Local ui-local toggles (e.g. toggleSteps on PlanCard): declare `let stepsOpen = $state(false);` right after `$props()` (no helper functions in <script>), update it inline via `onclick={() => { stepsOpen = !stepsOpen; toggleSteps(); }}`, wire aria-expanded and aria-controls on the button, and render the toggled content (e.g. plan.steps list plus a short empty sentence when there are none). For page filter buttons (e.g. All/Tracker/Claude on Scheduled, Pending/History on Vault), declare `let activeFilter = $state("all");` (or bind to a prop), bind dynamic aria-pressed={activeFilter === "..."}, and update it inline on click.',
				'Typography rule: pages and components MUST NEVER set a generic or custom font-family (never font-family: sans-serif, serif, or -apple-system); use only font-family: inherit or a valid app font token (var(--hx-font-family-sans) / var(--hx-font-family-body), or var(--hx-font-family-code) for ids and commits).',
				cfg.mock ? '' : pinnedApiPrompt(root, { ...input, ...(reusedList.length ? { reusedComponents: reusedList } : {}) }),
				visualRepair ? buildVisualRepairPrompt(visualRepair) : ''
			]
				.filter(Boolean)
				.join('\n'),
			async (prompt, attempt) => {
				const repairEffort = attempt > 0 || visualRepair?.effort === 'high' ? 'high' : undefined;
				const output = record.parse(await fn(input, promptModel(deps, prompt, repairEffort)));
				if (draft) output['ui-part-code'] = resolveProjectMarks(output['ui-part-code']);
				const apiIssues =
					!cfg.mock && !draft && input.planCommit && input['prepared-targets']
						? uiTargetApiIssues(root, input.planCommit, input['prepared-targets'], output['ui-part-code'])
						: [];
				const fieldIssues =
					!cfg.mock && !draft && input.planCommit && input['prepared-targets'] && apiIssues.length === 0
						? uiTargetFieldIssues(root, input.planCommit, input['prepared-targets'], output['ui-part-code'])
						: [];
				const moduleIssues =
					!draft && Array.isArray(input['prepared-targets'])
						? await uiModuleCheckIssues(input['prepared-targets'], output['ui-part-code'])
						: [];
				const colorIssues = !draft ? uiColorTokenIssues(root, output['ui-part-code']) : [];
				const toggleFontIssues = !draft ? uiLocalToggleAndFontIssues(promptPlan, output['ui-part-code'], root) : [];
				const unchangedIssues = reusedList.length ? verifyReusedUnchanged(root, reusedList) : [];
				const issues = [
					...verifyUi(
						promptPlan,
						output['ui-part-code'],
						draft ? input.approvedPlan : undefined,
						pinnedCatalogProps,
						reusedPaths
					),
					...moduleIssues,
					...colorIssues,
					...toggleFontIssues,
					...apiIssues,
					...fieldIssues,
					...unchangedIssues
				];
				if (issues.length) saveRejectedAttempt(cfg.outDir, attempt, output['ui-part-code']);
				return { output, issues };
			},
			repairBudget(cfg)
		);
		await publishWiringArtifacts(cfg, ctx, { ...plan, issues }, true);
		if (issues.length)
			throw Object.assign(Error('UI wiring failed: ' + issues.slice(0, 4).join(' / ')), {
				code: cfg.mock ? 'INVALID_BUILD_REQUEST' : 'E_CHECK_FAILED',
				repairAttempts
			});
		if (repairAttempts.length > 1) ctx.bag._stepRepairAttempts = repairAttempts;
		return output;
	};
}

function inferStep(root: string, cfg: FactoryRunConfig, fn: FactoryStepFn): FactoryStepFn {
	return (input, deps) => {
		const baseline = resolveWiring(root, input, {});
		const allowedPaths = resolveFinalPaths(root, baseline.target, baseline.plan.bindings);
		const pinnedTargets = plannedFixtureTargets(baseline.plan);
		return inferWithFixtures(
			instruction(root, input, baseline.plan.bindings),
			async (text) => record.parse(await fn(input, promptModel(deps, text))),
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

export function wireStep(cfg: FactoryRunConfig, ctx: FactoryRunContext, options: FactoryRunOptions, step: string) {
	return (loaded: FactoryLoadedStep) => {
		const { fn } = loaded;
		const root = options.uiProjectRoot ?? cfg.root;
		const operation = cfg.spec.name + '/' + step;
		if (operation === 'UIPlanFactory/load-and-capture') {
			loaded.fn = (input, deps) =>
				fn(
					{ ...input, ...(input.manifest ? { manifest: hydrateManifestObject(root, input.manifest) } : {}) },
					wrapManifestDeps(root, deps)
				);
		}
		if (operation === 'UIPlanFactory/infer-data') loaded.fn = inferStep(root, cfg, fn);
		if (operation === 'UIPlanFactory/save-plan') {
			loaded.fn = async (input, deps) => {
				const { plan, result } = await save({ root, cfg, run: ctx, model: options.model }, fn, input, deps);
				await publishWiringArtifacts(cfg, ctx, plan);
				return result;
			};
		}
		if (operation === 'UIBuildFactory/code-part' && (!cfg.mock || ctx.bag.wiringPath || ctx.bag.planCommit))
			loaded.fn = buildStep(root, cfg, ctx, fn);
		wireDesignStep(cfg, ctx, options, step)(loaded);
		return loaded;
	};
}

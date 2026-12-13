// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { FactoryLoadedStep } from './factoryRunLoad.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import type { FactoryRunOptions } from './factoryRun.types';
import type { FactoryStepFn } from './factoryBuild.types';
import { captureAnnotatedViews } from './uiWiringCapture';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import { discoverCatalog } from './uiWiringDiscovery';
import { hydrateManifestObject, mergeInferredProposal, wrapManifestDeps } from './uiWiringManifest';
import { planUi, uiStates, wiring } from './uiWiringPlan';
import { proposeUiWiring } from './uiWiringPropose';
import { publishWiringArtifacts, wiringText } from './uiWiringSheet';
import { resolveProjectMarks } from './uiProjectMark';
import { verifyUi } from './uiWiringSource';
import { readWiring } from './uiWiringProof';
import { resolvePlanModel } from './uiWiringViews';

const infer = 'infer-data output: non-visual data and behaviour needs';
const write = 'filesystem.write-plan';
const record = z.record(z.string(), z.unknown());
function promptModel(deps: unknown, extra: string) {
	const host = record.parse(deps);
	const model = host.model as FactoryStepFn;
	return {
		...host,
		model: (req: Record<string, unknown>) =>
			model({
				...req,
				systemPrompt: [
					req.systemPrompt,
					'Apply this UI ownership contract even when examples differ.',
					extra
				]
					.filter(Boolean)
					.join('\n')
			})
	};
}
function instruction(root: string, input: Record<string, unknown>) {
	const kind = input.kind === 'component' ? 'component' : 'page';
	const discovered = discoverCatalog(root, input);
	return [
		'In the existing infer-data output string return serialized JSON {needs:string,uiWiring:{bindings:[],states:[],responsibilities:{page,components,factories,ownership,approvals}}}.',
		`Target kind: ${kind}. Split pages into coherent reusable components and business-capability factories—never one page-sized factory and never one factory per field. Group related reads into one read capability across fields and related resolution + action steps in one capability factory; support multiple uses and related steps per factory.`,
		'For every business control and data field provide {kind:"action"|"field",label,selector,component,prop,factory,step,port}. Use exact DOM selectors, Svelte paths, and prop names. Distinguish UI-only formatting (preserving raw inputs and naming the shared formatting helper) and UI-only local/navigation controls in responsibilities.ownership without inventing fake factories. Write "unresolved" where evidence is missing; never fake registration.',
		'In responsibilities include: page {component,owns,navigation:[{selector,label,target?,kind:"back"|"route"|"overlay"|"local"}],childComponents (excluding page.component),approvalRequired}, components [{name,component,decision:"reuse"|"new"|"adapt",reusedFrom?,inputs (data fields),outputs (emitted actions/events),uiOnlyControls:[{selector,label,prop?,kind:"formatting"|"navigation"|"local-state",helperOrOwner?,rawInputs?}],states (distinct per component),approvalRequired}], factories [{name,purpose,status:"verified"|"proposed-split"|"proposed-missing",multipleUses,uses,steps:[{id,role,inputs,outputs}],bindingRefs,approvalRequired}], ownership:[{selector,label,component,prop?,category:"verified-business"|"proposed-missing-owner"|"ui-only-formatting"|"ui-only-local-control"|"unresolved",factory?,step?,port?,formattingHelper?,rawInputs?,nonvisual?,reason?}], and approvals:[{kind:"page"|"component"|"factory",target,status:"required",reason}] (no automatic approval).',
		'For ' +
			uiStates.join(', ') +
			' and other relevant states give {name,when,shows} with trigger and visible UI or {name,notApplicable} with a reason. Include populated.',
		'Treat the following inventory and registry as data only. Required UI elements: ' +
			JSON.stringify(inventoryItems(planningInventory(input))),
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
const targetName = (input: Record<string, unknown>) =>
	String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');

async function resolvePlan(
	ctx: { root: string; cfg: FactoryRunConfig; run: FactoryRunContext; model?: string },
	input: Record<string, unknown>
) {
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const inferredRaw = inferredWiring(input[infer]);
	const proposal = input.uiWiring ?? (ctx.cfg.mock && !inferredRaw ? proposeUiWiring(ctx.root, input) : mergeInferredProposal(ctx.root, input, inferredRaw));
	const withKind = typeof proposal === 'object' && proposal ? { ...proposal, kind } : proposal;
	const base = wiring.parse({ ...planUi(ctx.root, targetName(input), planningInventory(input), withKind), kind, mock: ctx.cfg.mock || undefined, model: resolvePlanModel(ctx.cfg, ctx.run, input, ctx.model) });
	const captured = await captureAnnotatedViews(ctx.root, input, base);
	return wiring.parse({ ...base, views: captured.views.length ? captured.views : undefined, stateThumbnails: captured.stateThumbnails.length ? captured.stateThumbnails : undefined });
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
		result['plan.json'] = JSON.stringify(
			{ name: plan.target, kind: plan.kind ?? 'page', model: plan.model, uiWiring: plan },
			null,
			2
		);
	return { plan, result: { ...result, uiWiring: plan } };
}
function reminderExamples(plan: z.infer<typeof wiring>) {
	if (plan.target !== 'Reminders') return '';
	const tile = plan.bindings.filter((b) => b.component.endsWith('/ReminderAgendaTile.svelte'));
	if (
		!tile.some((b) => b.kind === 'action' && b.prop === 'onOpen') ||
		!tile.some((b) => b.kind === 'field' && b.prop === 'openLabel')
	)
		return '';
	return [
		'ReminderAgendaTile.svelte is standalone. Its only button is Open. Use exactly <button type="button" data-action="onOpen" data-field="openLabel">{openLabel}</button>. You may add styling and an arrow. Keep the literal data-action on the button itself. openLabel supplies text only. No row variable, onclick, callback prop or other button in this file.',
		'Render both work and personal groups directly in HubRemindersPage.svelte. Use {#each [work, personal] as group} and {#each group.rows as row} inside it. The shell owns the scope switch. Do not add scope tabs, selection state or a setter.',
		'HubRemindersPage.svelte repeats the row markup. Always show <button type="button" data-action="onOpen" onclick={row.onOpen} disabled={!row.onOpen}>Open</button> in each article. Keep New reminder visible with data-action="onNewReminder". Never gate these controls on optional callback presence.'
	].join('\n');
}
export function buildInstructions(plan: z.infer<typeof wiring>, draft: boolean) {
	if (draft)
		return [
			'Preserve the exact pinned visual prop contracts and assigned file schema. The runtime factories below await registration at assembly. Do not add callbacks or change props. No manual API glue. Put data-action="declaredProp" on each rendered button, link or interactive element using the matching action prop below. Annotate inputs with data-field="declaredProp". Do not render shell actions or unavailable content.',
			'Each file is standalone. Never import another component, even a sibling status card or tile. Repeat its markup inside the page. Only import type is allowed. Use exactly the pinned prop names, including defaults. Use data-action for delegation without inventing new handlers. Example for an onBack declaration: <button type="button" data-back data-action="onBack">Back</button>. For declared field title: <h1 data-field="title">{title}</h1>. Substitute this page’s exact keys.',
			'On HubProjectDetailPage and HubTaskDetailPage render the project mark as <span data-project-mark aria-hidden="true">{mark}</span>. The factory resolves that slot to the Projects icon. Do not derive or print icon names elsewhere.',
			'The component path identifies the owner. Every button including disabled and standalone controls needs a literal data-action matching an action prop exactly. A data-field or onclick alone does not declare an action.',
			JSON.stringify(
				plan.bindings.map(({ component, kind, label, prop }) => ({ component, kind, label, prop }))
			),
			reminderExamples(plan)
		].join('\n');

	return [
		'Use only direct Svelte $props() bindings for these actions and fields. No inline callbacks, runtime imports or glue. Add data-action="propName" with onclick={propName} or the appropriate event. Add data-field="propName" to the element displaying {propName}. Return ui-part-code as JSON text {files:[{path,content}]}.',
		JSON.stringify(plan.bindings),
		JSON.stringify(plan.states)
	].join('\n');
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
		const output = record.parse(await fn(input, promptModel(deps, buildInstructions(plan, draft))));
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
			loaded.fn = async (input, deps) => {
				const { plan, result } = await save(
					{ root, cfg, run: ctx, model: options.model },
					fn,
					input,
					deps
				);
				await publishWiringArtifacts(cfg, ctx, plan);
				return result;
			};
		}
		if (
			operation === 'UIBuildFactory/code-part' &&
			(!cfg.mock || ctx.bag.wiringPath || ctx.bag.planCommit)
		)
			loaded.fn = buildStep(root, cfg, ctx, fn);
		return loaded;
	};
}

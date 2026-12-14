import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { dependentsOfChatBuildingBlock, isChatSharedBuildingBlock } from '../../../configs/agents-providers/chatSharedPartsConfig';
import type { FactoryStepFn } from './factoryBuild.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { pinnedApiPrompt } from './factoryRunUiApiPrompt';
import { repairUiCode } from './factoryRunUiPrompt';
import { buildVisualRepairPrompt, type UiVisualRepairBrief } from './factoryRunUiRepairLoop';
import { readReusedTargetApis, readUiTargetApis, uiTargetApiIssues } from './factoryRunUiTargetApis';
import { detectReplacedTargetCallers } from './factoryRunUiTargetConsumers';
import { verifyReusedUnchanged, type ReusedCatalogComponent } from './factoryRunUiTargets';
import { uiModuleCheckIssues, uiTargetFieldIssues } from './moduleUnitTestUiCheck';
import { uiColorTokenIssues } from './uiColorTokenCheck';
import { resolveProjectMarks } from './uiProjectMark';
import {
	formatAcceptedBaselinePrompt,
	resolveAcceptedTargetBaseline,
	type AcceptedTargetBaseline
} from './uiWiringAcceptedBaseline';
import {
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	parseUiBundleFiles,
	requiredBundlePaths,
	resolveAcceptedCatalogFiles
} from './uiWiringBundleMerge';
import { resolveUiWiringDesign } from './uiWiringDesign';
import { uiLocalToggleAndFontIssues } from './uiWiringLocalToggleFont';
import { runPinPreflight } from './uiWiringPinPreflight';
import { readWiring } from './uiWiringProof';
import { isDraftPlan, promptModel, recordSchema, repairBudget } from './uiWiringRunPlan';
import { buildInstructions } from './uiWiringRunPrompts';
import { publishWiringArtifacts } from './uiWiringSheet';
import { verifyUi } from './uiWiringSource';

const CODE_PART_RULES = [
	'Sample text, dates, timestamps, names, and counts shown in the approved design HTML are illustrative only and MUST ALWAYS be bound to their dynamic props/fields — never hardcode design sample dates or names into Svelte markup.',
	'For every parameterized route in the plan (containing :param such as /projects/:id, /projects/:id/parts, /projects/:id/parts/pages/:partid, /tasks/:id, /needs-you/:itemId), NEVER emit a literal ":param" in href; build the href from the fixed route segments with each :param wrapped directly in encodeURIComponent(<row>.<idField>) — NO String(), NO ?? or || fallback (e.g. never String(row.id ?? "") or String(consumer.unitId || "")). Segment mapping: /projects/:id ALWAYS uses encodeURIComponent(projectId) (or encodeURIComponent(project.id) on ProjectDetail / encodeURIComponent(overview.projectId) on ProjectParts — NEVER row.id of a part!); row segments use the real id field from the plan fixture (e.g. consumer.unitId for part.consumers, task.id for task, ask.itemId for asks, row.id for parts).',
	'When a child card component has a bound action in the plan (e.g. openChat on AgentCard/ScheduledCard, review on VaultRequestCard), the parent page MUST declare that action in $props() and pass it to the child (e.g. <AgentCard agent={row} openChat={openChat} />), and the card button MUST invoke it with the record (e.g. onclick={() => openChat(agent)}), never omitting it or falling back to an empty () => {}.',
	'Explorer rules: (1) mark active/aria-current="page" ONLY on the link whose route equals this page own route (on ProjectParts overview, NO tab in nav.ex-tabs is active; at most one active link per nav); (2) on ProjectParts, every section (#pages, #components, #factories) MUST render its own empty sentence ("No pages yet", "No components yet", "No factories yet") when empty; (3) in breadcrumbs, NEVER hardcode "Harness" or "Card" and NEVER render or fall back to projectId as visible text — render {overview?.projectName || "Project"} (or {items[0]?.projectName || "Project"} / {part?.projectName || "Project"}) for the project crumb (keep projectId in href only) and {part?.title ?? part?.name} for the part crumb.',
	'Local ui-local toggles (e.g. toggleSteps on PlanCard): declare `let stepsOpen = $state(false);` right after `$props()` (no helper functions in <script>), update it inline via `onclick={() => { stepsOpen = !stepsOpen; toggleSteps(); }}`, wire aria-expanded and aria-controls on the button, and render the toggled content (e.g. plan.steps list plus a short empty sentence when there are none). For page filter buttons (e.g. All/Tracker/Claude on Scheduled, Pending/History on Vault), declare `let activeFilter = $state("all");` (or bind to a prop), bind dynamic aria-pressed={activeFilter === "..."}, and update it inline on click.',
	'Typography rule: pages and components MUST NEVER set a generic or custom font-family (never font-family: sans-serif, serif, or -apple-system); use only font-family: inherit or a valid app font token (var(--hx-font-family-sans) / var(--hx-font-family-body), or var(--hx-font-family-code) for ids and commits).'
];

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

function resolvePinnedCatalogProps(
	root: string,
	cfg: FactoryRunConfig,
	input: Record<string, unknown>,
	reusedList: ReusedCatalogComponent[]
): Map<string, Set<string>> | undefined {
	if (cfg.mock || typeof input.planCommit !== 'string' || !Array.isArray(input['prepared-targets'])) {
		return undefined;
	}
	return new Map([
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
	]);
}

export function buildStep(
	root: string,
	cfg: FactoryRunConfig,
	ctx: FactoryRunContext,
	fn: FactoryStepFn
): FactoryStepFn {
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
		const pinnedCatalogProps = resolvePinnedCatalogProps(root, cfg, input, reusedList);
		if (!cfg.mock && !draft && typeof input.planCommit === 'string' && Array.isArray(input['prepared-targets'])) {
			const callers = detectReplacedTargetCallers(root, input.planCommit, input['prepared-targets'], promptPlan.bindings);
			if (callers.length) ctx.tally.callersToBeUpdated = callers;
		}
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
		const coordinatorFindings =
			typeof input._coordinatorFindings === 'string' && input._coordinatorFindings.trim()
				? input._coordinatorFindings.trim()
				: undefined;
		const coordinatorPrompt =
			coordinatorFindings && !visualRepair
				? `Required by the coordinator (MANDATORY — satisfy EVERY point below in round 1):\n${coordinatorFindings}`
				: '';
		if (coordinatorPrompt || visualRepair?.coordinatorFindings?.trim()) {
			const list = (ctx.tally.findingsInPrompts ??= []);
			if (!list.includes('code-part')) list.push('code-part');
		}
		const seededAccepted =
			!cfg.mock && !draft && !visualRepair ? resolveAcceptedCatalogFiles(root, promptPlan, reusedPaths) : new Map();
		const lockedSeeds = new Map([...seededAccepted.entries()].filter(([, s]) => s.locked));
		if (lockedSeeds.size) {
			ctx.tally.lockedBuildingBlocks = [...lockedSeeds.entries()].map(([path, s]) => ({
				name: basename(path, '.svelte'),
				path,
				sha256: s.sha256,
				sourceBuild: s.sourceBuild
			}));
		}
		if (isChatSharedBuildingBlock(promptPlan.target)) {
			ctx.tally.rebuildAffectedCards = {
				block: promptPlan.target,
				...dependentsOfChatBuildingBlock(promptPlan.target)
			};
		}
		const requiredPaths = requiredBundlePaths(promptPlan, reusedPaths);
		const requiredFilesPrompt =
			!draft && !visualRepair ? formatRequiredFilesPrompt(requiredPaths, seededAccepted) : '';
		const acceptedBaselines: AcceptedTargetBaseline[] =
			!cfg.mock && !draft && !visualRepair
				? requiredPaths
						.filter((p) => !seededAccepted.has(p))
						.map((p) => resolveAcceptedTargetBaseline(root, p))
						.filter((b): b is AcceptedTargetBaseline => Boolean(b))
				: [];
		const acceptedBaselinePrompt = formatAcceptedBaselinePrompt(acceptedBaselines);
		const latestKnownFiles = new Map<string, string>();
		for (const [path, seed] of seededAccepted) latestKnownFiles.set(path, seed.content);
		for (const f of parseUiBundleFiles(visualRepair?.previousCode) ?? []) latestKnownFiles.set(f.path, f.content);
		const { output, issues, repairAttempts, ruleConflict } = await repairUiCode(
			[
				buildInstructions(promptPlan, draft, root, reusedPaths),
				...CODE_PART_RULES,
				requiredFilesPrompt,
				acceptedBaselinePrompt,
				cfg.mock ? '' : pinnedApiPrompt(root, { ...input, ...(reusedList.length ? { reusedComponents: reusedList } : {}) }),
				coordinatorPrompt,
				visualRepair ? buildVisualRepairPrompt(visualRepair) : ''
			]
				.filter(Boolean)
				.join('\n'),
			async (prompt, attempt, bestOutput) => {
				const repairEffort = attempt > 0 || visualRepair?.effort === 'high' ? 'high' : undefined;
				const out = recordSchema.parse(await fn(input, promptModel(deps, prompt, repairEffort)));
				if (draft) out['ui-part-code'] = resolveProjectMarks(out['ui-part-code']);
				const mergeBase = new Map(latestKnownFiles);
				const bestCode =
					bestOutput && typeof bestOutput === 'object' && 'ui-part-code' in bestOutput
						? (bestOutput as Record<string, unknown>)['ui-part-code']
						: undefined;
				for (const f of parseUiBundleFiles(bestCode) ?? []) mergeBase.set(f.path, f.content);
				const merged = mergeUiBundleFiles(mergeBase, out['ui-part-code'], lockedSeeds);
				if (merged) {
					for (const p of merged.returnedPaths) latestKnownFiles.set(p, merged.files.get(p) ?? '');
					out['ui-part-code'] = merged.mergedJson;
				}
				const apiIssues =
					!cfg.mock && !draft && input.planCommit && input['prepared-targets']
						? uiTargetApiIssues(root, input.planCommit, input['prepared-targets'], out['ui-part-code'])
						: [];
				const fieldIssues =
					!cfg.mock && !draft && input.planCommit && input['prepared-targets'] && apiIssues.length === 0
						? uiTargetFieldIssues(root, input.planCommit, input['prepared-targets'], out['ui-part-code'])
						: [];
				const moduleIssues =
					!draft && Array.isArray(input['prepared-targets'])
						? await uiModuleCheckIssues(input['prepared-targets'], out['ui-part-code'])
						: [];
				const issuesList = [
					...(merged?.lockedViolations ?? []),
					...verifyUi(promptPlan, out['ui-part-code'], draft ? input.approvedPlan : undefined, pinnedCatalogProps, reusedPaths),
					...moduleIssues,
					...(!draft ? uiColorTokenIssues(root, out['ui-part-code']) : []),
					...(!draft ? uiLocalToggleAndFontIssues(promptPlan, out['ui-part-code'], root) : []),
					...apiIssues,
					...fieldIssues,
					...(reusedList.length ? verifyReusedUnchanged(root, reusedList) : [])
				];
				if (issuesList.length) saveRejectedAttempt(cfg.outDir, attempt, out['ui-part-code']);
				return { output: out, issues: issuesList };
			},
			repairBudget(cfg)
		);
		await publishWiringArtifacts(cfg, ctx, { ...plan, issues }, true);
		if (ruleConflict) {
			throw Object.assign(
				Error(
					`rule conflict: alternating validation findings — set A: [${ruleConflict.setA.slice(0, 3).join(' / ')}] vs set B: [${ruleConflict.setB.slice(0, 3).join(' / ')}]`
				),
				{ code: 'E_RULE_CONFLICT', status: 'rule conflict', ruleConflict, repairAttempts }
			);
		}
		if (issues.length) {
			throw Object.assign(Error('UI wiring failed: ' + issues.slice(0, 4).join(' / ')), {
				code: cfg.mock ? 'INVALID_BUILD_REQUEST' : 'E_CHECK_FAILED',
				repairAttempts
			});
		}
		if (repairAttempts.length > 1) ctx.bag._stepRepairAttempts = repairAttempts;
		return output;
	};
}

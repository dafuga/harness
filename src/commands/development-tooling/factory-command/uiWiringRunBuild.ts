import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { dependentsOfChatBuildingBlock, isChatSharedBuildingBlock } from '../../../configs/agents-providers/chatSharedPartsConfig';
import type { FactoryStepFn } from './factoryBuild.types';
import type { FactoryRunConfig, FactoryRunContext } from './factoryRunRunner.types';
import { auditUiBundleCodeSizeIssues, codeSizePromptLine } from './factoryBuildCodeAudit';
import { pinnedApiPrompt } from './factoryRunUiApiPrompt';
import { repairUiCode } from './factoryRunUiPrompt';
import { buildVisualRepairPrompt, type UiVisualRepairBrief } from './factoryRunUiRepairLoop';
import { readReusedTargetApis, readUiTargetApis, uiTargetApiIssues } from './factoryRunUiTargetApis';
import { detectReplacedTargetCallers } from './factoryRunUiTargetConsumers';
import { verifyReusedUnchanged, type ReusedCatalogComponent } from './factoryRunUiTargets';
import { uiModuleCheckIssues, uiTargetFieldIssues } from './moduleUnitTestUiCheck';
import { normalizeUnknownHubTokens, uiColorTokenIssues } from './uiColorTokenCheck';
import { resolveProjectMarks } from './uiProjectMark';
import {
	formatAcceptedBaselinePrompt,
	resolveAcceptedTargetBaseline,
	type AcceptedTargetBaseline
} from './uiWiringAcceptedBaseline';
import { resolveBuildFileContract } from './uiWiringBuildFiles';
import {
	formatExistingBundleFilesPrompt,
	formatRequiredFilesPrompt,
	mergeUiBundleFiles,
	parseUiBundleFiles,
	resolveAcceptedCatalogFiles
} from './uiWiringBundleMerge';
import { resolveUiWiringDesign } from './uiWiringDesign';
import { uiLocalToggleAndFontIssues } from './uiWiringLocalToggleFont';
import { runPinPreflight } from './uiWiringPinPreflight';
import { readWiring } from './uiWiringProof';
import { resolveResumeCodeBase } from './uiWiringResumeBase';
import { isDraftPlan, promptModel, recordSchema, repairBudget } from './uiWiringRunPlan';
import { buildInstructions } from './uiWiringRunPrompts';
import { publishWiringArtifacts } from './uiWiringSheet';
import { verifyUi } from './uiWiringSource';
import { resolveLockedChildSources } from './uiWiringSafeComponentHref';

const CODE_PART_RULES = [
	'$props() static defaults ONLY: every default in $props() MUST be an empty literal (\'\', 0, false, null, [], {}, () => {}). NEVER write a non-empty object or array default such as `now = { dayIndex: -1, topPct: 0 }` or `run = { id: "" }`; correct example: `let { now = {}, run = {}, items = [] }: Props = $props();` (and read `now?.topPct ?? 0` inside the template or `$derived`).',
	'NEVER reference `document`, `window`, `setTimeout`, `setInterval`, or global listeners in `<script>` (reading `document.activeElement` is allowed ONLY inside an `onkeydown` function): handle Escape via `onkeydown` on the `role="dialog"` element calling `close()`, manage dialog focus with `bind:this={ref}` + `ref?.focus()`, and capture the opening button for focus return from `event.currentTarget` (NOT `document.activeElement`); correct example: `let openerEl = $state<HTMLElement | null>(null); function handleOpen(e: MouseEvent) { openerEl = e.currentTarget as HTMLElement | null; } function handleClose() { open = false; openerEl?.focus(); }`.',
	'Sample text, dates, timestamps, names, and counts shown in the approved design HTML are illustrative only and MUST ALWAYS be bound to their dynamic props/fields — never hardcode design sample dates or names into Svelte markup.',
	'For every parameterized route in the plan (containing :param such as /projects/:id, /projects/:id/parts, /projects/:id/parts/pages/:partid, /tasks/:id, /needs-you/:itemId), NEVER emit a literal ":param" in href; build the href from the fixed route segments with each :param wrapped directly in encodeURIComponent(<row>.<idField>) — NO String(), NO ?? or || fallback (e.g. never String(row.id ?? "") or String(consumer.unitId || "")). Segment mapping: /projects/:id ALWAYS uses encodeURIComponent(projectId) (or encodeURIComponent(project.id) on ProjectDetail / encodeURIComponent(overview.projectId) on ProjectParts — NEVER row.id of a part!); row segments use the real id field from the plan fixture (e.g. consumer.unitId for part.consumers, task.id for task, ask.itemId for asks, row.id for parts).',
	'When a child card component has a bound action in the plan (e.g. openChat on AgentCard/ScheduledCard, review on VaultRequestCard), the parent page MUST declare that action in $props() and pass it to the child (e.g. <AgentCard agent={row} openChat={openChat} />), and the card button MUST invoke it with the record (e.g. onclick={() => openChat(agent)}), never omitting it or falling back to an empty () => {}.',
	'Explorer rules: (1) mark active/aria-current="page" ONLY on the link whose route equals this page own route (on ProjectParts overview, NO tab in nav.ex-tabs is active; at most one active link per nav); (2) on ProjectParts, every section (#pages, #components, #factories) MUST render its own empty sentence ("No pages yet", "No components yet", "No factories yet") when empty; (3) in breadcrumbs, NEVER hardcode "Harness" or "Card" and NEVER render or fall back to projectId as visible text — render {overview?.projectName || "Project"} (or {items[0]?.projectName || "Project"} / {part?.projectName || "Project"}) for the project crumb (keep projectId in href only) and {part?.title ?? part?.name} for the part crumb.',
	'Local ui-local toggles (e.g. toggleSteps on PlanCard): declare `let stepsOpen = $state(false);` right after `$props()` (no helper functions in <script>), update it inline via `onclick={() => { stepsOpen = !stepsOpen; toggleSteps(); }}`, wire aria-expanded and aria-controls on the button, and render the toggled content (e.g. plan.steps list plus a short empty sentence when there are none). For page filter buttons (e.g. All/Tracker/Claude on Scheduled, Pending/History on Vault), declare `let activeFilter = $state("all");` (or bind to a prop), bind dynamic aria-pressed={activeFilter === "..."}, and update it inline on click.',
	'Typography rule: pages and components MUST NEVER set a generic or custom font-family (never font-family: sans-serif, serif, or -apple-system); use only font-family: inherit or a valid app font token (var(--hx-font-family-sans) / var(--hx-font-family-body), or var(--hx-font-family-code) for ids and commits).'
];

type PersistentCodeRepairState = {
	target: string;
	latestKnownFiles: Map<string, string>;
	bestFiles?: Map<string, string>;
	bestIssues?: string[];
	nextRejectedSeq: number;
};

function toStringMap(raw: unknown): Map<string, string> {
	if (raw instanceof Map) {
		const out = new Map<string, string>();
		for (const [k, v] of raw.entries()) if (typeof k === 'string' && typeof v === 'string') out.set(k, v);
		return out;
	}
	if (Array.isArray(raw)) {
		const out = new Map<string, string>();
		for (const entry of raw) {
			if (Array.isArray(entry) && typeof entry[0] === 'string' && typeof entry[1] === 'string') {
				out.set(entry[0], entry[1]);
			}
		}
		return out;
	}
	if (raw && typeof raw === 'object') {
		const out = new Map<string, string>();
		for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
			if (typeof v === 'string') out.set(k, v);
		}
		return out;
	}
	return new Map();
}

export function getPersistentRepairState(bag: Record<string, unknown>, target: string): PersistentCodeRepairState {
	const raw = bag._uiCodeRepairState as Partial<PersistentCodeRepairState> | undefined;
	if (raw && raw.target === target) {
		const bestFiles = raw.bestFiles !== undefined ? toStringMap(raw.bestFiles) : undefined;
		const hydrated: PersistentCodeRepairState = {
			target,
			latestKnownFiles: toStringMap(raw.latestKnownFiles),
			...(bestFiles && bestFiles.size > 0 ? { bestFiles } : {}),
			...(Array.isArray(raw.bestIssues) ? { bestIssues: raw.bestIssues.filter((i): i is string => typeof i === 'string') } : {}),
			nextRejectedSeq: typeof raw.nextRejectedSeq === 'number' && Number.isFinite(raw.nextRejectedSeq) ? raw.nextRejectedSeq : 0
		};
		bag._uiCodeRepairState = hydrated;
		return hydrated;
	}
	const created: PersistentCodeRepairState = { target, latestKnownFiles: new Map(), nextRejectedSeq: 0 };
	bag._uiCodeRepairState = created;
	return created;
}

/** Files locked byte-for-byte during pure automated visual repair; unlocked when coordinatorFindings may span multiple files. */
export function computePreservedNonFailingFiles(
	prevFiles: ReadonlyArray<{ path: string; content: string }>,
	visualRepair: { failingPart?: string; failingParts?: string[]; coordinatorFindings?: string }
): Map<string, string> {
	const preserved = new Map<string, string>();
	if (visualRepair.coordinatorFindings?.trim()) return preserved;
	const failingParts = new Set(
		visualRepair.failingParts?.length
			? visualRepair.failingParts
			: visualRepair.failingPart
				? [visualRepair.failingPart]
				: []
	);
	if (failingParts.size === 0) return preserved;
	for (const f of prevFiles) {
		if (!failingParts.has(basename(f.path, '.svelte'))) preserved.set(f.path, f.content);
	}
	return preserved;
}

/** Resolve accepted catalog seeds for code-part; in visualRepair rounds return ONLY locked building blocks (never unlocked seeds). */
export function resolveCodePartAcceptedSeeds(
	root: string,
	promptPlan: Parameters<typeof resolveAcceptedCatalogFiles>[1],
	opts: { mock: boolean; draft: boolean; visualRepair?: boolean; reusedPaths?: ReadonlySet<string> }
) {
	if (opts.mock || opts.draft) return new Map();
	const all = resolveAcceptedCatalogFiles(root, promptPlan, opts.reusedPaths);
	if (!opts.visualRepair) return all;
	return new Map([...all.entries()].filter(([, s]) => s.locked));
}

export function saveRejectedAttempt(
	outDir: string | undefined,
	state: { nextRejectedSeq: number },
	attempt: number,
	rawCode: unknown,
	issues: readonly string[],
	model?: string
): string | undefined {
	if (!outDir || typeof rawCode !== 'string') return undefined;
	try {
		const parsed = JSON.parse(rawCode) as { files?: Array<{ path?: string; content?: string }> };
		let seq = state.nextRejectedSeq;
		while (existsSync(join(outDir, 'rejected', String(seq)))) seq += 1;
		state.nextRejectedSeq = seq + 1;
		const folder = join(outDir, 'rejected', String(seq));
		mkdirSync(folder, { recursive: true });
		const written: string[] = [];
		for (const f of parsed.files ?? []) {
			if (typeof f.path !== 'string' || typeof f.content !== 'string') continue;
			const safeRel = f.path.replace(/^\/+/, '').replace(/\.\./g, '_');
			const dest = join(folder, safeRel);
			mkdirSync(dirname(dest), { recursive: true });
			writeFileSync(dest, f.content, 'utf8');
			written.push(f.path);
		}
		writeFileSync(
			join(folder, 'findings.json'),
			JSON.stringify(
				{
					sequence: seq,
					attempt,
					...(model ? { model } : {}),
					fileCount: written.length,
					files: written,
					issueCount: issues.length,
					issues: [...issues],
					savedAt: new Date().toISOString()
				},
				null,
				2
			) + '\n',
			'utf8'
		);
		return folder;
	} catch {
		return undefined;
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
		const seededAccepted = resolveCodePartAcceptedSeeds(root, promptPlan, {
			mock: cfg.mock,
			draft,
			visualRepair: Boolean(visualRepair),
			reusedPaths
		});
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
		const fileContract = resolveBuildFileContract({
			plan: promptPlan,
			preparedTargets: input['prepared-targets'],
			reusedPaths,
			lockedPaths: new Set(lockedSeeds.keys())
		});
		const requiredPaths = fileContract.requiredPaths;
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
		const repairState = getPersistentRepairState(ctx.bag, promptPlan.target);
		const latestKnownFiles = repairState.latestKnownFiles;
		for (const [path, seed] of seededAccepted) {
			if (!latestKnownFiles.has(path) || seed.locked) latestKnownFiles.set(path, seed.content);
		}
		let preserveNonFailingFiles = new Map<string, string>();
		if (visualRepair?.previousCode) {
			const prevFiles = parseUiBundleFiles(visualRepair.previousCode) ?? [];
			// Always start visual repair from the exact passing base bundle (not a broken earlier repair).
			repairState.latestKnownFiles.clear();
			repairState.bestFiles = undefined;
			repairState.bestIssues = undefined;
			for (const f of prevFiles) latestKnownFiles.set(f.path, f.content);
			preserveNonFailingFiles = computePreservedNonFailingFiles(prevFiles, visualRepair);
		}
		const validateCandidate = async (rawCode: string, lockedViolations: string[] = []): Promise<string[]> => {
			const apiIssues =
				!cfg.mock && !draft && input.planCommit && input['prepared-targets']
					? uiTargetApiIssues(root, input.planCommit, input['prepared-targets'], rawCode, fileContract.allowedPaths)
					: [];
			const fieldIssues =
				!cfg.mock && !draft && input.planCommit && input['prepared-targets'] && apiIssues.length === 0
					? uiTargetFieldIssues(root, input.planCommit, input['prepared-targets'], rawCode)
					: [];
			const moduleIssues =
				!draft && Array.isArray(input['prepared-targets'])
					? await uiModuleCheckIssues(input['prepared-targets'], rawCode, fileContract.partToPath)
					: [];
			const lockedChildSources = resolveLockedChildSources(
				reusedPaths,
				new Map([...lockedSeeds.entries()].map(([p, s]) => [p, s.content])),
				root
			);
			return [
				...lockedViolations,
				...verifyUi(
					promptPlan,
					rawCode,
					draft ? input.approvedPlan : undefined,
					pinnedCatalogProps,
					reusedPaths,
					lockedChildSources
				),
				...moduleIssues,
				...(!draft ? uiColorTokenIssues(root, rawCode, new Set(lockedSeeds.keys())) : []),
				...(!draft ? uiLocalToggleAndFontIssues(promptPlan, rawCode, root) : []),
				...(!draft ? auditUiBundleCodeSizeIssues(root, rawCode) : []),
				...apiIssues,
				...fieldIssues,
				...(reusedList.length ? verifyReusedUnchanged(root, reusedList) : [])
			];
		};
		const resumeBaseDir = typeof ctx.bag._resumeBaseDir === 'string' ? ctx.bag._resumeBaseDir : undefined;
		const resumeSourceOutDir = typeof ctx.bag._resumeSourceOutDir === 'string' ? ctx.bag._resumeSourceOutDir : undefined;
		const expectedPlanSha =
			typeof input.planSha256 === 'string'
				? input.planSha256
				: typeof ctx.bag.planSha256 === 'string'
					? ctx.bag.planSha256
					: undefined;
		const recordNormalizations = (items: Array<{ path: string; from: string; to: string }>) => {
			if (!items.length) return;
			const list = (ctx.tally.normalized ??= []);
			const seen = new Set(list.map((n) => `${n.path}|${n.from}|${n.to}`));
			for (const item of items) {
				const k = `${item.path}|${item.from}|${item.to}`;
				if (!seen.has(k)) {
					seen.add(k);
					list.push(item);
				}
			}
		};
		const applyNormalizationAndLocks = (rawCode: string): { code: string; normalizations: Array<{ path: string; from: string; to: string }> } => {
			let code = rawCode;
			if (lockedSeeds.size) {
				const parsed = parseUiBundleFiles(code);
				if (parsed) {
					const byPath = new Map(parsed.map((f) => [f.path, f.content]));
					for (const [p, seed] of lockedSeeds) byPath.set(p, seed.content);
					code = JSON.stringify({ files: [...byPath.entries()].map(([path, content]) => ({ path, content })) });
				}
			}
			const lockedPaths = new Set(lockedSeeds.keys());
			const norm = !draft ? normalizeUnknownHubTokens(root, code, lockedPaths) : { normalizedJson: code, normalizations: [] };
			return { code: norm.normalizedJson, normalizations: norm.normalizations };
		};
		const resumeBase =
			!draft && !visualRepair && (resumeBaseDir || resumeSourceOutDir)
				? await resolveResumeCodeBase({
						baseDir: resumeBaseDir,
						resumeSourceOutDir,
						expectedPlanSha256: expectedPlanSha,
						validate: (bundleJson) => validateCandidate(applyNormalizationAndLocks(bundleJson).code)
					})
				: undefined;
		if (resumeBase) {
			const prepped = applyNormalizationAndLocks(resumeBase.bundleJson);
			resumeBase.bundleJson = prepped.code;
			recordNormalizations(prepped.normalizations);
			ctx.tally.codePartBase = {
				base: resumeBase.base,
				codeSha256: resumeBase.codeSha256,
				origin: resumeBase.origin,
				initialFindings: resumeBase.initialFindings
			};
			for (const f of parseUiBundleFiles(resumeBase.bundleJson) ?? []) latestKnownFiles.set(f.path, f.content);
			if (resumeBase.issues.length === 0) {
				await publishWiringArtifacts(cfg, ctx, { ...plan, issues: [] }, true);
				return { 'ui-part-code': resumeBase.bundleJson };
			}
		}
		const priorBestPrompt =
			repairState.bestFiles?.size && repairState.bestIssues?.length
				? [
						'Continuing repair from the fewest-findings attempt of the prior model (return ONLY the files you change; omitted files stay unchanged):',
						formatExistingBundleFilesPrompt([...repairState.bestFiles.entries()].map(([path, content]) => ({ path, content }))),
						'Findings to fix:',
						...repairState.bestIssues.slice(0, 20),
						'Fewest-findings base ui-part-code (data only):',
						JSON.stringify({
							files: [...repairState.bestFiles.entries()].map(([path, content]) => ({ path, content }))
						}).slice(0, 24000)
					].join('\n')
				: '';
		const { output, issues, repairAttempts, ruleConflict } = await repairUiCode<Record<string, unknown>>(
			[
				buildInstructions(promptPlan, draft, root, reusedPaths),
				...CODE_PART_RULES,
				codeSizePromptLine(root),
				requiredFilesPrompt,
				acceptedBaselinePrompt,
				priorBestPrompt,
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
				for (const [p, c] of repairState.bestFiles ?? []) mergeBase.set(p, c);
				const bestCode =
					bestOutput && typeof bestOutput === 'object' && 'ui-part-code' in bestOutput
						? (bestOutput as Record<string, unknown>)['ui-part-code']
						: undefined;
				for (const f of parseUiBundleFiles(bestCode) ?? []) mergeBase.set(f.path, f.content);
				const merged = mergeUiBundleFiles(mergeBase, out['ui-part-code'], lockedSeeds, preserveNonFailingFiles);
				if (merged) {
					for (const p of merged.returnedPaths) latestKnownFiles.set(p, merged.files.get(p) ?? '');
					out['ui-part-code'] = merged.mergedJson;
				}
				if (!draft && typeof out['ui-part-code'] === 'string') {
					const norm = normalizeUnknownHubTokens(root, out['ui-part-code'], new Set(lockedSeeds.keys()));
					if (norm.normalizations.length) {
						out['ui-part-code'] = norm.normalizedJson;
						recordNormalizations(norm.normalizations);
						for (const f of parseUiBundleFiles(norm.normalizedJson) ?? []) {
							latestKnownFiles.set(f.path, f.content);
							merged?.files.set(f.path, f.content);
						}
					}
				}
				const issuesList = await validateCandidate(
					typeof out['ui-part-code'] === 'string' ? out['ui-part-code'] : '',
					merged?.lockedViolations ?? []
				);
				if (merged && (!repairState.bestIssues || issuesList.length < repairState.bestIssues.length)) {
					repairState.bestFiles = new Map(merged.files);
					repairState.bestIssues = [...issuesList];
				}
				if (issuesList.length) {
					saveRejectedAttempt(cfg.outDir, repairState, attempt, out['ui-part-code'], issuesList, cfg.model);
				}
				return { output: out, issues: issuesList };
			},
			Math.max(repairBudget(cfg), resumeBase ? 1 : 0),
			undefined,
			resumeBase
				? { output: { 'ui-part-code': resumeBase.bundleJson }, issues: resumeBase.issues }
				: repairState.bestFiles?.size && repairState.bestIssues?.length
					? {
							output: {
								'ui-part-code': JSON.stringify({
									files: [...repairState.bestFiles.entries()].map(([path, content]) => ({ path, content }))
								})
							},
							issues: repairState.bestIssues
						}
					: undefined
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

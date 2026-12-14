// @harness-uid u_kw7hf3onif
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { planStateReachIssues } from './factoryRunUiStateReach';
import { designCoverageIssues } from './uiWiringDesignCoverage';
import { ensureExplorerPlanClean, explorerPlanIssues } from './uiWiringExplorerChecks';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import {
	ensureHubPagesShellBindings,
	hubPagesShellStates,
	isHubPagesShellTarget
} from './uiWiringShellStates';
import {
	hubScheduledCalendarStates,
	isHubScheduledTarget,
	normalizeScheduledPlan
} from './uiWiringScheduledStates';
import {
	isTasksBoardTarget,
	tasksBoardDefaultBindings,
	tasksBoardStates
} from './uiWiringTasksBoardStates';
import { draftReplyCardDefaultBindings, draftReplyCardStates, isDraftReplyCardTarget } from './uiWiringDraftReplyStates';
import { draftEditorDefaultBindings, draftEditorStates, isDraftEditorTarget } from './uiWiringDraftEditorStates';
import { agentChatDefaultBindings, agentChatStates, isAgentChatTarget } from './uiWiringAgentChatStates';
import { isSessionCardTarget, sessionCardDefaultBindings, sessionCardName, sessionCardStates } from './uiWiringSessionCardStates';
import { chatBlockDefaultBindings, chatBlockName, chatBlockStates } from './uiWiringChatSharedStates';
import { syncInventoryAndCalloutsFromBindings } from './uiWiringCountParity';
import { normalizePlanBindings } from './uiWiringReplayBindings';
import { normalizePlanDesign } from './uiWiringReplayDesign';
import type { NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import {
	repairMissingPreviewUrls,
	syncPlanDocFile,
	syncReceiptFile
} from './uiWiringReplayPreviewUrls';
import { appendExtraTargetStates, HUB_PAGE_STATE_FRAME_STATES } from './uiWiringReplaySamples';
import { normalizeHubPageState } from './uiWiringReplayStatesCore';
import { normalizeExplorerAndDetailState } from './uiWiringReplayStatesExplorer';
import { ensureRouteParamBindings, missingRouteParamIssues } from './uiWiringRouteParams';
import { resolveOwner } from './uiWiringRegistry';
import { missingPreviewAssetIssues } from './uiWiringSlotMap';
import { stateFixtureIssues } from './uiWiringStateFixtures';

export type { NormalizablePlan };

function normalizePlanStates(
	plan: NormalizablePlan,
	pageComp: string | undefined,
	isTaskDetail: boolean,
	hasPageHeadingTitle: boolean
): { states: StateLike[]; changed: boolean } {
	if (plan.target === 'HubPageStateFrame') {
		const changed = JSON.stringify(plan.states) !== JSON.stringify(HUB_PAGE_STATE_FRAME_STATES);
		return { states: HUB_PAGE_STATE_FRAME_STATES, changed };
	}
	if (isFeedbackWidgetTarget(plan.target)) {
		const canonical = feedbackWidgetStates() as StateLike[];
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isHubPagesShellTarget(plan.target)) {
		const canonical = hubPagesShellStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isHubScheduledTarget(plan.target)) {
		const canonical = hubScheduledCalendarStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isTasksBoardTarget(plan.target)) {
		const canonical = tasksBoardStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isDraftReplyCardTarget(plan.target)) {
		const canonical = draftReplyCardStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isDraftEditorTarget(plan.target)) {
		const canonical = draftEditorStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	if (isAgentChatTarget(plan.target)) {
		const canonical = agentChatStates();
		return { states: canonical, changed: JSON.stringify(plan.states) !== JSON.stringify(canonical) };
	}
	const sc = sessionCardName(plan.target);
	if (sc) { const c = sessionCardStates(sc); return { states: c, changed: JSON.stringify(plan.states) !== JSON.stringify(c) }; }
	const cb = chatBlockName(plan.target);
	if (cb) { const c = chatBlockStates(cb); return { states: c, changed: JSON.stringify(plan.states) !== JSON.stringify(c) }; }
	const isExplorerPartDetail = /^Project(?:Page|Component|Factory)Detail$/i.test(plan.target);
	let changed = false;
	const states = plan.states.map((st) => {
		const hubRes = normalizeHubPageState(st, plan, pageComp);
		const expRes = normalizeExplorerAndDetailState(
			hubRes.state,
			plan.target,
			pageComp,
			isExplorerPartDetail,
			isTaskDetail,
			hasPageHeadingTitle
		);
		if (hubRes.changed || expRes.changed) changed = true;
		return expRes.state;
	});
	if (appendExtraTargetStates(states, plan.target, pageComp)) changed = true;
	return { states, changed };
}

/**
 * Post-proposal deterministic normalizer:
 * (1) Normalize Explorer breadcrumbs, target-specific bindings, design markup, and state fixtures.
 * (2) Drop duplicate page-level taskTitle/title field binding when PageHeading.svelte owns title.
 */
export function normalizeProposalPlan<T extends NormalizablePlan>(plan: T): { plan: T; changed: boolean } {
	const hasPageHeadingTitle = plan.bindings.some(
		(b) => b.kind === 'field' && b.component.endsWith('/PageHeading.svelte') && b.prop === 'title'
	);
	const pageComp = plan.bindings.find((b) => b.component.includes('/pages/'))?.component;
	const isTaskDetail = /^(?:Hub)?TaskDetail(?:Page)?$/i.test(plan.target);

	const bindRes0 = normalizePlanBindings(plan, pageComp, isTaskDetail, hasPageHeadingTitle);
	const canonBindings = isTasksBoardTarget(plan.target)
		? tasksBoardDefaultBindings()
		: isDraftReplyCardTarget(plan.target)
			? draftReplyCardDefaultBindings()
			: isDraftEditorTarget(plan.target)
				? draftEditorDefaultBindings()
				: isAgentChatTarget(plan.target)
					? agentChatDefaultBindings()
					: sessionCardName(plan.target)
						? sessionCardDefaultBindings(sessionCardName(plan.target)!)
						: chatBlockName(plan.target)
							? chatBlockDefaultBindings(chatBlockName(plan.target)!)
							: null;
	const bindRes = isHubPagesShellTarget(plan.target)
		? (() => { const sh = ensureHubPagesShellBindings(bindRes0.bindings); return { bindings: sh.bindings, changed: bindRes0.changed || sh.changed }; })()
		: canonBindings
			? { bindings: canonBindings, changed: bindRes0.changed || JSON.stringify(bindRes0.bindings) !== JSON.stringify(canonBindings) }
			: bindRes0;
	const designRes = normalizePlanDesign(plan, pageComp);
	const stateRes = normalizePlanStates(designRes.plan, pageComp, isTaskDetail, hasPageHeadingTitle);

	const cleaned = ensureExplorerPlanClean({ ...designRes.plan, bindings: bindRes.bindings, states: stateRes.states });
	const withParams = ensureRouteParamBindings(cleaned.plan);
	const finalPlan = withParams.plan as T;
	let filterChanged = normalizeScheduledPlan(finalPlan, pageComp);
	if ((isTasksBoardTarget(finalPlan.target) || isDraftReplyCardTarget(finalPlan.target) || isDraftEditorTarget(finalPlan.target) || isAgentChatTarget(finalPlan.target) || isSessionCardTarget(finalPlan.target) || Boolean(chatBlockName(finalPlan.target))) && Array.isArray(finalPlan.inventory)) {
		const allowed = new Set(finalPlan.bindings.map((b) => b.selector));
		const filtered = finalPlan.inventory.filter((i) => allowed.has(i.selector));
		if (filtered.length !== finalPlan.inventory.length) {
			finalPlan.inventory = filtered;
			filterChanged = true;
		}
	}

	if (Array.isArray(finalPlan.components)) {
		finalPlan.components = finalPlan.components.map((comp) => {
			const owned = finalPlan.bindings.filter((b) => b.component === comp.component);
			return {
				...comp,
				actions: owned.filter((b) => b.kind === 'action').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				fields: owned.filter((b) => b.kind === 'field').map((b) => `${b.prop} -> ${b.factory}.${b.step}`)
			};
		});
	}
	const synced = syncInventoryAndCalloutsFromBindings(finalPlan);
	const changed = bindRes.changed || designRes.changed || stateRes.changed || cleaned.changed || withParams.changed || filterChanged || synced;
	return { plan: finalPlan, changed };
}

/** Replay normalization and all plan checks on a stored run folder with an honest receipt entry. */
export function replayNormalizePlanRun(runDir: string, root: string): { ok: boolean; issues: string[] } {
	const wiringPath = join(runDir, 'ui-wiring.json');
	const stored = JSON.parse(readFileSync(wiringPath, 'utf8')) as NormalizablePlan;
	const { plan } = normalizeProposalPlan(stored);
	for (const row of plan.bindings) {
		if (row.factory !== 'ui-local' && row.factory !== 'route' && (!row.moduleSha256 || !row.definitionSha256)) {
			try {
				Object.assign(row, resolveOwner(root, row));
			} catch { /* keep unresolved so verify reports it */ }
		}
	}
	if (Array.isArray(plan.components)) {
		const comps = new Set(plan.bindings.map((b) => b.component));
		plan.components = [...comps].map((component) => {
			const owned = plan.bindings.filter((b) => b.component === component);
			const missing = [...new Set(owned.filter((b) => b.factory !== 'ui-local' && b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256)).map((b) => b.factory))];
			return {
				component,
				actions: owned.filter((b) => b.kind === 'action').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				fields: owned.filter((b) => b.kind === 'field').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				missingFactories: missing
			};
		});
	}
	const repairedStates = repairMissingPreviewUrls(plan.states, plan.target, root);
	if (repairedStates.changed) plan.states = repairedStates.value;

	const designViewports = (plan.design ?? []).filter(
		(d): d is { viewport: 'desktop' | 'tablet' | 'phone'; html: string; css: string } =>
			d.viewport === 'desktop' || d.viewport === 'tablet' || d.viewport === 'phone'
	);
	const issues = [
		...explorerPlanIssues(plan),
		...designCoverageIssues(plan.target, plan.kind ?? 'page', designViewports, plan.bindings),
		...missingRouteParamIssues(plan),
		...stateFixtureIssues(plan),
		...missingPreviewAssetIssues(plan.states, root),
		...planStateReachIssues(plan)
	];
	plan.issues = [...new Set(issues)];
	writeFileSync(wiringPath, JSON.stringify(plan, null, 2) + '\n', 'utf8');
	syncPlanDocFile(join(runDir, 'plan.json'), plan);
	syncReceiptFile(join(runDir, 'run-receipt.json'), plan);
	return { ok: plan.issues.length === 0, issues: plan.issues };
}

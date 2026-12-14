// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { withStaticRouteFixtures } from './uiWiringStateFixturesValue';
import { inventoryItems } from './uiWiringInventory';
import { collectionsCommandIssues, correctCollectionBindings, correctCollectionInventory } from './uiWiringCollections';
import { collectDomainIssues } from './domainRegistryPlan';
import { compositionIssues, compositionSpecFor } from './uiWiringComposition';
import { validHubRouteIssues, writeOnSelectionControlIssues } from './uiWiringBoundElement';
import { homeBindings, homeInventory } from './uiHomeOperationBindings';
import { needsInventory } from './uiWiringNeedsCommand';
import { needsPlanAdjustment } from './uiWiringNeedsTyped';
import { type PlanRow, type PlanRowContext, resolvePlannedRow } from './uiWiringPlanPorts';
import { typedCatalogue } from './uiWiringTypedBind';
import { ensureRouteParamBindings, missingRouteParamIssues } from './uiWiringRouteParams';
import { explorerPlanIssues } from './uiWiringExplorerChecks';
import { planFilterRuleIssues, resolvePlanFilterRules } from './uiWiringFilterRules';
import { normalizeProposalPlan } from './uiWiringReplayNormalize';
import { proposal, wiring } from './uiWiringPlanSchema';
import { correctHubComponentBindings, rebindHubComponentStates, verifyHubComponentApi } from './uiWiringPlanHub';
import { coverage, rowRouteIssues, selfRouteIssues, uiLocalDataIssues } from './uiWiringPlanChecks';

export {
	HUB_FEEDBACK_DEFAULT_NOTE,
	feedbackNoteOrDefault,
	proposal,
	stateReach,
	stateReachAction,
	uiStates,
	wiring
} from './uiWiringPlanSchema';
export {
	correctHubComponentBindings,
	hubComponentPath,
	isHubComponentTarget,
	rebindHubComponentStates
} from './uiWiringPlanHub';
export { coverage, rowRouteIssues, selfRouteIssues, uiLocalDataIssues } from './uiWiringPlanChecks';

function resolveTypedCatalogue(root: string, issues: string[]) {
	const typed = typedCatalogue(root);
	if (!typed) return { hasTypedError: false, catalogue: null };
	if ('error' in typed) {
		issues.push('Typed Hub API catalogue unresolved: ' + typed.error);
		return { hasTypedError: true, catalogue: null };
	}
	return { hasTypedError: false, catalogue: typed.catalogue };
}

function findDetailRecord(target: string, effective: readonly PlanRow[], heading: string): PlanRow | undefined {
	if (!/(?:Detail|DetailPage)$/i.test(target.trim())) return undefined;
	return effective.find((r) => r.kind === 'field' && r.component !== heading && r.factory !== 'ui-local' && r.factory !== 'route');
}

function normalizeHeadingRow(row: PlanRow, detailRecord: PlanRow | undefined): PlanRow {
	let next = row;
	if (/#account-btn|\.avatar|header\.topbar|\.sidebar|\.tabbar/i.test(next.selector)) {
		next = { ...next, selector: 'main h1, h1#ny-title, h1' };
	}
	if (detailRecord && next.factory === 'ui-local') {
		next = { ...next, factory: detailRecord.factory, step: detailRecord.step, port: detailRecord.port, apiRequest: detailRecord.apiRequest };
	}
	return next;
}

function defaultHeadingTitleRow(heading: string, detailRecord: PlanRow | undefined): PlanRow {
	return {
		kind: 'field',
		component: heading,
		selector: 'main h1, h1#ny-title, h1',
		label: 'Title',
		prop: 'title',
		factory: detailRecord?.factory ?? 'ui-local',
		step: detailRecord?.step ?? 'title',
		port: detailRecord?.port ?? 'title',
		apiRequest: detailRecord?.apiRequest ?? 'local only'
	};
}

function normalizePageHeadingBindings(
	target: string,
	effective: PlanRow[],
	states: z.infer<typeof proposal>['states']
): void {
	const heading = compositionSpecFor(target)?.required.find((r) => r.name === 'PageHeading')?.component;
	if (!heading) return;
	const detailRecord = findDetailRecord(target, effective, heading);
	for (let i = 0; i < effective.length; i++) {
		if (effective[i].component === heading && effective[i].prop === 'title') {
			effective[i] = normalizeHeadingRow(effective[i], detailRecord);
		}
	}
	const hasFixtureTitle = states.some((s) => 'fixtureProps' in s && s.fixtureProps?.[heading]?.title !== undefined);
	if (hasFixtureTitle && !effective.some((row) => row.component === heading && row.prop === 'title')) {
		effective.push(defaultHeadingTitleRow(heading, detailRecord));
	}
}

export function planUi(root: string, target: string, inventory: unknown, input: unknown) {
	const items = inventoryItems(inventory);
	const parsed = proposal.safeParse(input);
	const issues: string[] = parsed.success ? [] : ['Missing or malformed ownership and state declarations'];
	const data = parsed.data ?? { bindings: [], states: [] };
	const adjustment = needsPlanAdjustment(target, data.bindings);
	const needsRows = adjustment?.rows ?? data.bindings;
	const effective = correctHubComponentBindings(root, target, homeBindings(target, correctCollectionBindings(target, needsRows)));
	normalizePageHeadingBindings(target, effective, data.states);
	if (adjustment) issues.push(...adjustment.issues);
	issues.push(...collectionsCommandIssues(target, needsRows), ...compositionIssues(target, effective));
	const inv = adjustment ? needsInventory(effective) : homeInventory(target, correctCollectionInventory(target, needsRows, items), needsRows);
	coverage(inv, { ...data, bindings: effective }, issues);
	issues.push(
		...rowRouteIssues(effective),
		...selfRouteIssues(target, effective),
		...validHubRouteIssues(effective),
		...writeOnSelectionControlIssues(effective),
		...uiLocalDataIssues(effective)
	);
	const resolved = resolveTypedCatalogue(root, issues);
	const catalogue = verifyHubComponentApi(root, target, resolved.catalogue, issues);
	const fallbackKeys = new Set<string>();
	const ctx: PlanRowContext = { root, target, hasTypedError: resolved.hasTypedError, catalogue, hasAdjustment: adjustment !== null, issues, fallbackKeys };
	const bindings = effective.flatMap((rawRow) => resolvePlannedRow(ctx, rawRow));
	issues.push(...collectDomainIssues(target, bindings, fallbackKeys));
	const rawPlan = {
		version: 1 as const,
		target,
		inventory: inv,
		bindings,
		components: componentMappings({ bindings }),
		states: withStaticRouteFixtures(rebindHubComponentStates(root, target, data.states), bindings),
		issues
	};
	const { plan: normalized } = normalizeProposalPlan(rawPlan);
	const { plan: withRouteParams } = ensureRouteParamBindings(normalized);
	withRouteParams.components = componentMappings({ bindings: withRouteParams.bindings });
	const resolvedFilterRules = resolvePlanFilterRules(withRouteParams);
	if (resolvedFilterRules.length && !withRouteParams.filterRules?.length) {
		withRouteParams.filterRules = resolvedFilterRules;
	}
	withRouteParams.issues.push(
		...missingRouteParamIssues(withRouteParams),
		...explorerPlanIssues(withRouteParams),
		...planFilterRuleIssues(withRouteParams)
	);
	return wiring.parse(withRouteParams);
}

const isNonFactoryBinding = (b: { factory: string; apiRequest?: string }) =>
	b.factory === 'route' || (b.factory === 'ui-local' && b.apiRequest === 'local only');

export function componentMappings(plan: Pick<z.infer<typeof wiring>, 'bindings'>) {
	const map = new Map<string, { component: string; actions: string[]; fields: string[]; missingFactories: Set<string> }>();
	for (const b of plan.bindings) {
		const row = map.get(b.component) ?? { component: b.component, actions: [], fields: [], missingFactories: new Set<string>() };
		const entry =
			b.kind === 'route'
				? `${b.prop} -> route ${b.route ?? b.step}${b.factory !== 'route' ? ` -> ${b.factory}.${b.step}` : ''}`
				: `${b.prop} -> ${b.factory}.${b.step}`;
		if (b.kind === 'field') row.fields.push(entry);
		else row.actions.push(entry);
		if (!isNonFactoryBinding(b) && (!b.moduleSha256 || !b.definitionSha256)) row.missingFactories.add(b.factory);
		map.set(b.component, row);
	}
	return [...map.values()].map((r) => ({ component: r.component, actions: r.actions, fields: r.fields, missingFactories: [...r.missingFactories] }));
}

export function missingFactories(plan: z.infer<typeof wiring>) {
	return [...new Set(plan.bindings.filter((b) => !isNonFactoryBinding(b) && (!b.moduleSha256 || !b.definitionSha256)).map((b) => b.factory))];
}

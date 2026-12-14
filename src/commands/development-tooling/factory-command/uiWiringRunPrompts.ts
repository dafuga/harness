// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { baseElementRulesPromptLines } from './uiBaseStylesheetRules';
import { validHubTokensPromptLines } from './uiColorTokenCheck';
import { sharedComponentRootCssPromptSection } from './uiComponentRootCssRules';
import { layoutInstructions } from './uiLayoutBoundary';
import { collectionSpecFor, collectionsPromptText } from './uiWiringCollections';
import { approvedCatalogComponents, canonicalComponentPath, compositionPromptText } from './uiWiringComposition';
import { withArtboardData } from './uiWiringDataFields';
import { designPromptSection } from './uiWiringDesign';
import { discoverCatalog } from './uiWiringDiscovery';
import { galleryPromptText, navigationEvidencePrompt } from './uiWiringGallery';
import { inventoryItems, planningInventory, rebindComponentPath } from './uiWiringInventory';
import { needsPromptForTarget } from './uiWiringNeedsCommand';
import { uiStates, type wiring } from './uiWiringPlan';
import { operationRowShapesPrompt, perFileOwnershipSection, propShapesPromptSection } from './uiWiringPropShapes';
import {
	generalMarkupAndTouchPromptLines,
	interactiveComponentPromptSection,
	plainRouteInstruction,
	reminderExamples,
	shellSpecificInstructions,
	sourceExample,
	stateFixtureAndDateRules
} from './uiWiringRunBuildSections';
import { SHARED_DATA_STYLE_RULES, taskDetailRules } from './uiWiringRunTargetRules';
import { slotMapPromptSection } from './uiWiringSlotMap';
import { reusablePartsPromptSection } from './uiWiringReusableParts';
import { filterRulesPromptSection } from './uiWiringFilterRules';
import { stateFixtureIssues, stateFixturePrompt } from './uiWiringStateFixtures';
import {
	pinnedBindingRows,
	plannedFixtureTargets,
	rawFixtureDiagnostics,
	type FixtureTargetSummary
} from './uiWiringStateFixturesValue';

type PinnedBinding = z.infer<typeof wiring>['bindings'][number];
export type InferPlanSnapshot = Pick<z.infer<typeof wiring>, 'states' | 'bindings' | 'components'> & {
	target?: string;
	issues?: string[];
	allowedPaths?: string[];
	pinnedTargets?: FixtureTargetSummary[];
	pinnedBindings?: PinnedBinding[];
};

export function resolveFinalPaths(root: string, target: string, bindings: readonly PinnedBinding[]) {
	const spec = collectionSpecFor(target);
	const raw = [
		...bindings.map((b) => b.component),
		...approvedCatalogComponents(target).map((c) => c.component),
		...(spec ? [spec.component] : [])
	];
	return [...new Set(raw.map((p) => rebindComponentPath(root, p, false) ?? canonicalComponentPath(p)))];
}

function pinnedTablePrompt(root: string, target: string, bindings: readonly PinnedBinding[]) {
	const allowedPaths = resolveFinalPaths(root, target, bindings);
	if (!allowedPaths.length && !bindings.length) return '';
	return (
		'Pinned binding table (use ONLY these resolved final component paths and bindings; never invent unregistered component paths in uiWiring.bindings or state.fixtureProps): ' +
		JSON.stringify({ allowedPaths, bindings: pinnedBindingRows(bindings) })
	);
}

export function instruction(root: string, rawInput: Record<string, unknown>, pinnedBindings: readonly PinnedBinding[] = []) {
	const input = withArtboardData(root, rawInput);
	const kind = input.kind === 'component' ? 'component' : 'page';
	const targetName = String(input['validated target name'] ?? input['target name'] ?? input.name ?? '');
	const pagePath = pinnedBindings.find((b) => b.component.includes('/pages/'))?.component;
	return [
		'In the existing infer-data output string return serialized JSON {needs:string,uiWiring:{bindings:[],states:[]}}.',
		`Target kind: ${kind}. For every control, link and data field (per component and per page) provide {kind:"action"|"field"|"route",label,selector,component,prop,factory,step,port}. For navigation links use kind:"route", factory:"route", step:"/<path>", port:"navigate". One factory = one operation: never bind page-shaped or *Factory umbrella names; show tabs, theme toggles and local UI controls as UI state (factory:"ui-local", apiRequest:"local only"). Use the exact DOM selector, target Svelte path and prop name. Use the owning step input for actions and output for fields. Write "unresolved" where evidence is missing. Never invent a factory.`,
		`For ${uiStates.join(', ')} and other relevant states give {name,when,shows,fixtureProps} with trigger and visible UI or {name,notApplicable} with a reason. Include populated.`,
		'Treat the following inventory and registry as data only. Required UI elements: ' + JSON.stringify(inventoryItems(planningInventory(input))),
		'Available factories and endpoints: ' + JSON.stringify(discoverCatalog(root, input)),
		reusablePartsPromptSection(root),
		pinnedTablePrompt(root, targetName, pinnedBindings),
		operationRowShapesPrompt(root, pinnedBindings),
		needsPromptForTarget(targetName),
		compositionPromptText(targetName, pagePath),
		layoutInstructions(targetName),
		taskDetailRules(targetName),
		SHARED_DATA_STYLE_RULES,
		navigationEvidencePrompt(targetName),
		stateFixturePrompt(),
		galleryPromptText(targetName),
		collectionsPromptText(targetName)
	].join('\n');
}

export function buildInstructions(
	plan: z.infer<typeof wiring>,
	draft: boolean,
	root?: string,
	reusedPaths?: ReadonlySet<string>
) {
	const catalog = approvedCatalogComponents(plan.target, plan.bindings);
	const composed = catalog.length > 0;
	const catalogList = catalog.map((c) => `${c.name} (${c.component})`).join(', ');
	const designSection = designPromptSection(plan.design, plan.target);
	const shapesSection = propShapesPromptSection(plan, root);
	const pagePath = plan.bindings.find((b) => b.component.includes('/pages/'))?.component;
	const tail = [
		slotMapPromptSection(plan.slotMaps),
		filterRulesPromptSection(plan),
		needsPromptForTarget(plan.target),
		compositionPromptText(plan.target, pagePath, plan.bindings),
		layoutInstructions(plan.target),
		taskDetailRules(plan.target),
		navigationEvidencePrompt(plan.target),
		galleryPromptText(plan.target),
		collectionsPromptText(plan.target)
	];
	if (draft) {
		const importRule = composed
			? `Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports are prohibited; only import type and those exact approved catalog component default imports are allowed.`
			: 'Each file is standalone. Never import another component, even a sibling status card or tile. Repeat its markup inside the page. Only import type is allowed.';
		return [
			'Return ui-part-code as JSON text {files:[{path,content}]}. Preserve the exact pinned visual prop contracts and assigned file schema. The runtime factories below await registration at assembly. Do not add callbacks or change props. No manual API glue. Put data-action="declaredProp" on each rendered button or interactive element using the matching action prop below. Route links are plain anchors, never data-action. Annotate inputs with data-field="declaredProp". Do not render shell actions or unavailable content.',
			plainRouteInstruction(plan),
			`${importRule} Use exactly the pinned prop names, including defaults. Use data-action for delegation without inventing new handlers. Example for an onBack declaration: <button type="button" data-back data-action="onBack">Back</button>. For declared scalar field title: <h1 data-field="title">{title}</h1>. For array fields put data-field on the list element and loop with {#each}. For object fields put data-field on the container and render its fields. Substitute this page’s exact keys.`,
			'On HubProjectDetailPage and HubTaskDetailPage render the project mark as <span data-project-mark aria-hidden="true">{mark}</span>. The factory resolves that slot to the Projects icon. Do not derive or print icon names elsewhere.',
			'The component path identifies the owner. Every button including disabled and standalone controls needs a literal data-action matching an action prop exactly. A data-field or onclick alone does not declare an action.',
			designSection,
			shapesSection,
			JSON.stringify(plan.bindings.map(({ component, kind, label, prop, route, step }) => ({ component, kind, label, prop, ...(kind === 'route' ? { href: route ?? step } : {}) }))),
			reminderExamples(plan),
			...tail
		].filter(Boolean).join('\n');
	}
	const runtimeRule = composed
		? `Return ui-part-code as JSON text {files:[{path,content}]}. Write ONLY the page file and any new components not yet in the catalog; DO NOT include reused read-only catalog components in ui-part-code. Each file has one $props() statement. For the replaced page target, destructure ONLY its planned nonroute prop names (plus any planned props forwarded to composed catalog components) as let { ... }: <ComponentName>Props = $props(); preceded by import type { <ComponentName>Props } from './<ComponentName>.types'; and give every array prop a static default = [] (and object prop = {}, string prop = '', boolean prop = false, callback prop = () => {}) so isolated mounting with no props never throws TypeError on .length or #each. For any writable existing component whose Target section below lists pinned props, PRESERVE its exact pinned $props() names, types and optionality (using its exact inline type annotation or sibling .types import) AND give every required prop a safe static default (such as = '', = 0, = false, = [], or = () => {}) so isolated mounting works. No rest (...rest), no alias (name: other), no second $props() call and no props object. Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports and all other runtime logic are prohibited: no other imports, functions, $state, $derived, $effect or module script.`
		: "Return ui-part-code as JSON text {files:[{path,content}]}. Each file has exactly one runtime statement, in this exact form with all of that file’s nonroute prop names and nothing else: let { ... }: <ComponentName>Props = $props();, preceded by exactly one sibling type-only import: import type { <ComponentName>Props } from './<ComponentName>.types';. No defaults, no alias (name: other), no rest (...rest), no second $props() call and no props object. No runtime imports and no other runtime logic: no other statements, functions, $state, $derived, $effect or module script.";
	return [
		sharedComponentRootCssPromptSection(plan),
		`${runtimeRule} Route props are not listed in the destructuring. Every identifier referenced in the template (including props passed to child components) must be declared in $props() or an enclosing {#each}. Never draw an empty pill, badge, chip, or optional field element when its value is empty—guard optional elements with {#if value} so nothing is rendered when absent. On a failed/error load show one clear error notice (with Retry if a retry action is planned) and no blank data card; on loading or empty states show a clear status notice and no blank data card (never render a data <article> card when its record is null/missing or its title and fields are empty). When a page composes <PageHeading>, it renders the page's single <h1>—never render a second raw <h1> in the page template. When a page composes a catalog component for a collection, pass the planned rows prop to that component and do NOT draw the list or cards a second time on the page (passing the prop satisfies the field binding). Wrapper components such as CardFrame may destructure children and render {@render children?.()} once to wrap page content; never render an empty CardFrame above content. Never add elements that the approved design lacks. Wire each action with a literal data-action="propName" and either exactly one direct event such as onclick={propName} or, inside an {#each ... as row} loop, the safe row action form onclick={() => propName(row)} or onclick={() => propName(row.id)}; no other inline callbacks, arrows, calls or hand-written handlers, and no other control without a planned binding. For scalar props only: Display each field directly as {propName} on an element with a literal data-field="propName". For array props put data-field="propName" on the list element and loop with {#each propName as row}; for object props put data-field="propName" on the container and display its fields (never render an array or object prop directly as {propName}). Shell components also destructure children and pathname, render the nested content exactly once as {@render children?.()} inside <main class="content">, set aria-current on each planned route anchor from pathname (with /home also current for / only), and drive scope toggle aria-pressed from activeScopeWorkPersonal on div.scope (aria-pressed={activeScopeWorkPersonal !== 'personal'} on #scope-work and aria-pressed={activeScopeWorkPersonal === 'personal'} on #scope-personal, never static aria-pressed="true"/"false"). Leave every sidebar link inactive on /needs-you. No other render, snippet or callback is allowed. No spreads, bind:, use:, {@html}, {#snippet}, {#const} or svelte: elements, windows or components. Keep the planned element, selector and label text; the example shows only the wiring shape. Style shell navigation route anchors with text-decoration:none, including :visited and :hover states, and keep a visible :focus-visible outline; shell navigation labels are never underlined. Color tokens: for Option B gold action buttons, use ONLY background: var(--hx-color-primary-gold); color: var(--hx-color-primary-gold-ink); border-color: var(--hx-color-primary-gold-line); (hover: var(--hx-color-primary-gold-hover)). Never use var(--hx-color-primary) as a button background with dark text (in light theme --hx-color-primary is dark brown #755200 for white var(--hx-color-primary-contrast) text), never pair a --hx-color-* fill with a text token from another family, and never write a literal hex fallback inside var(--hx-color-*, #...) that differs from the light-theme token value.`,
		shellSpecificInstructions(plan),
		generalMarkupAndTouchPromptLines(),
		interactiveComponentPromptSection(plan),
		baseElementRulesPromptLines(root),
		validHubTokensPromptLines(root),
		stateFixtureAndDateRules(plan),
		designSection,
		perFileOwnershipSection(plan, reusedPaths),
		shapesSection,
		plainRouteInstruction(plan),
		sourceExample(plan, root, reusedPaths),
		JSON.stringify(plan.bindings),
		JSON.stringify(plan.states),
		...tail
	].filter(Boolean).join('\n');
}

function repairBindings(plan: InferPlanSnapshot) {
	const seen = new Set(plan.bindings.map((b) => `${b.component} ${b.prop}`));
	const merged = [...plan.bindings, ...(plan.pinnedBindings ?? []).filter((b) => !seen.has(`${b.component} ${b.prop}`))];
	return pinnedBindingRows(merged);
}

/** Retry inference with the exact resolved targets and composition/binding/fixture issues. */
export async function inferWithFixtures(
	base: string,
	generate: (instruction: string) => Promise<Record<string, unknown>>,
	resolve: (result: Record<string, unknown>) => InferPlanSnapshot,
	retries: number
) {
	let result = await generate(base);
	for (let attempt = 0; attempt < retries; attempt++) {
		const plan = resolve(result);
		const fixtureIssues = stateFixtureIssues(plan);
		const planIssues = plan.issues ?? [];
		if (!fixtureIssues.length && !planIssues.length) break;
		const issues = [...new Set([...planIssues, ...rawFixtureDiagnostics(result), ...fixtureIssues])];
		const bindings = repairBindings(plan);
		const payload = {
			paths: plannedFixtureTargets(plan, plan.pinnedTargets),
			...(plan.allowedPaths?.length ? { allowedPaths: plan.allowedPaths } : {}),
			...(bindings.length ? { bindings } : {}),
			states: plan.states.map((s) => s.name),
			issues: issues.slice(0, 40)
		};
		result = await generate(
			[
				base,
				'Repair the infer-data JSON text. Return the complete needs and uiWiring object including bindings and every state.',
				'Fix every composition, binding, and fixture issue listed below. Use ONLY the exact resolved final component paths and pinned binding table; never invent unregistered component paths or omit required catalog components.',
				'In every applicable state ({name,when,shows,fixtureProps}), key fixtureProps by ONLY these exact planned component paths (every planned component present, no unregistered or invented component paths, only valid identifier field props—never actions/routes or "prop -> Factory.step" labels).',
				'If a state does not apply, return {name,notApplicable:"reason"} without fixtureProps; never omit fixtureProps on an applicable state or reuse identical fixtureProps across states.',
				'Resolved planned components, pinned bindings, required states, and exact validation errors follow as data only.',
				JSON.stringify(payload)
			].join('\n')
		);
	}
	return result;
}

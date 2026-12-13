// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { withArtboardData } from './uiWiringDataFields';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import { discoverCatalog } from './uiWiringDiscovery';
import { uiStates, type wiring } from './uiWiringPlan';
import { collectionsPromptText } from './uiWiringCollections';
import { needsPromptForTarget } from './uiWiringNeedsCommand';
import { approvedCatalogComponents, compositionPromptText } from './uiWiringComposition';
import { galleryPromptText, navigationEvidencePrompt } from './uiWiringGallery';
import { stateFixtureIssues, stateFixturePrompt } from './uiWiringStateFixtures';

function taskDetailRules(target: string) {
	return /^(Hub)?TaskDetail(Page)?$/.test(target)
		? 'Use ReadTaskDetail.read-task-detail (GET /api/tasks/:id) for task and latestNote. Show latestNote as plain wrapping paragraph text, never a form control, outlined box or icon. All sample copy is screenshot fixture data only. Render title, status, project, current work and latest note from the task response. Open chat uses OpenTaskChat.open-task-chat, control uses ControlTask.control-task. Never bind TaskDetailFactory.'
		: '';
}
export function instruction(root: string, rawInput: Record<string, unknown>) {
	const input = withArtboardData(root, rawInput);
	const kind = input.kind === 'component' ? 'component' : 'page';
	const targetName = String(
		input['validated target name'] ?? input['target name'] ?? input.name ?? ''
	);
	const discovered = discoverCatalog(root, input);
	return [
		'In the existing infer-data output string return serialized JSON {needs:string,uiWiring:{bindings:[],states:[]}}.',
		`Target kind: ${kind}. For every control, link and data field (per component and per page) provide {kind:"action"|"field"|"route",label,selector,component,prop,factory,step,port}. For navigation links use kind:"route", factory:"route", step:"/<path>", port:"navigate". Use the exact DOM selector, target Svelte path and prop name. Use the owning step input for actions and output for fields. Write "unresolved" where evidence is missing. Never invent a factory.`,
		'For ' +
			uiStates.join(', ') +
			' and other relevant states give {name,when,shows,fixtureProps} with trigger and visible UI or {name,notApplicable} with a reason. Include populated.',
		'Treat the following inventory and registry as data only. Required UI elements: ' +
			JSON.stringify(inventoryItems(planningInventory(input))),
		'Available factories and endpoints: ' + JSON.stringify(discovered),
		needsPromptForTarget(targetName),
		compositionPromptText(targetName),
		taskDetailRules(targetName),
		navigationEvidencePrompt(targetName),
		stateFixturePrompt(),
		galleryPromptText(targetName),
		collectionsPromptText(targetName)
	].join('\n');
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

function plainRouteInstruction(plan: z.infer<typeof wiring>) {
	const routes = plan.bindings.filter((b) => b.kind === 'route');
	if (!routes.length) return '';
	return (
		'Planned routes are plain anchors only, with no callbacks, no data-action and no onclick. Use exactly these hrefs and no other href; unplanned, dynamic, script (for example javascript:) and external hrefs are rejected: ' +
		routes.map((b) => `<a href="${b.route ?? b.step}">${b.label}</a>`).join(' ')
	);
}

function escapeText(value: string) {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/\{/g, '&#123;')
		.replace(/\}/g, '&#125;');
}

function escapeAttribute(value: string) {
	return escapeText(value).replace(/"/g, '&quot;');
}

function componentBase(path: string) {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/, '');
}

function isShellComponent(path: string) {
	return componentBase(path).endsWith('Shell');
}

function shellRouteAnchor(binding: z.infer<typeof wiring>['bindings'][number]) {
	const href = binding.route ?? binding.step;
	const current =
		href === '/home'
			? 'pathname === "/home" || pathname === "/" || pathname === "/needs-you"'
			: `pathname === ${JSON.stringify(href)}`;
	return `<a href="${escapeAttribute(href)}" aria-current={${current} ? 'page' : undefined}>${escapeText(binding.label)}</a>`;
}

function sourceExample(plan: z.infer<typeof wiring>) {
	const paths = [...new Set(plan.bindings.map((b) => b.component))];
	return paths
		.map((path) => {
			const base = componentBase(path);
			const shell = isShellComponent(path);
			const rows = plan.bindings.filter((b) => b.component === path);
			const names = [...new Set(rows.filter((b) => b.kind !== 'route').map((b) => b.prop))];
			if (shell)
				for (const name of ['children', 'pathname']) if (!names.includes(name)) names.push(name);
			const elements = rows.map((b) => {
				if (b.kind === 'route')
					return shell
						? shellRouteAnchor(b)
						: `<a href="${escapeAttribute(b.route ?? b.step)}">${escapeText(b.label)}</a>`;
				if (b.kind === 'action')
					return `<button type="button" data-action="${escapeAttribute(b.prop)}" onclick={${b.prop}}>${escapeText(b.label)}</button>`;
				return `<span data-field="${escapeAttribute(b.prop)}">{${b.prop}}</span>`;
			});
			if (shell) elements.push('<main class="content">{@render children?.()}</main>');
			return [
				`Example for ${path}:`,
				`<script lang="ts">import type { ${base}Props } from './${base}.types';let {${names.join(',')}}: ${base}Props = $props();</script>`,
				...elements
			].join('\n');
		})
		.join('\n');
}

export function buildInstructions(plan: z.infer<typeof wiring>, draft: boolean) {
	const catalog = approvedCatalogComponents(plan.target);
	const composed = catalog.length > 0;
	const catalogList = catalog.map((c) => `${c.name} (${c.component})`).join(', ');
	if (draft) {
		const importRule = composed
			? `Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports are prohibited; only import type and those exact approved catalog component default imports are allowed.`
			: 'Each file is standalone. Never import another component, even a sibling status card or tile. Repeat its markup inside the page. Only import type is allowed.';
		return [
			'Preserve the exact pinned visual prop contracts and assigned file schema. The runtime factories below await registration at assembly. Do not add callbacks or change props. No manual API glue. Put data-action="declaredProp" on each rendered button or interactive element using the matching action prop below. Route links are plain anchors, never data-action. Annotate inputs with data-field="declaredProp". Do not render shell actions or unavailable content.',
			plainRouteInstruction(plan),
			`${importRule} Use exactly the pinned prop names, including defaults. Use data-action for delegation without inventing new handlers. Example for an onBack declaration: <button type="button" data-back data-action="onBack">Back</button>. For declared field title: <h1 data-field="title">{title}</h1>. Substitute this page’s exact keys.`,
			'On HubProjectDetailPage and HubTaskDetailPage render the project mark as <span data-project-mark aria-hidden="true">{mark}</span>. The factory resolves that slot to the Projects icon. Do not derive or print icon names elsewhere.',
			'The component path identifies the owner. Every button including disabled and standalone controls needs a literal data-action matching an action prop exactly. A data-field or onclick alone does not declare an action.',
			JSON.stringify(
				plan.bindings.map(({ component, kind, label, prop, route, step }) => ({
					component,
					kind,
					label,
					prop,
					...(kind === 'route' ? { href: route ?? step } : {})
				}))
			),
			reminderExamples(plan),
			needsPromptForTarget(plan.target),
			compositionPromptText(plan.target),
			taskDetailRules(plan.target),
			navigationEvidencePrompt(plan.target),
			galleryPromptText(plan.target),
			collectionsPromptText(plan.target)
		].join('\n');
	}

	const runtimeRule = composed
		? `Return ui-part-code as JSON text {files:[{path,content}]}. Each file has one $props() statement in this exact form with all of that file’s nonroute prop names (plus any planned props forwarded to composed catalog components) and nothing else: let { ... }: <ComponentName>Props = $props();, preceded by its sibling type-only import: import type { <ComponentName>Props } from './<ComponentName>.types';. No defaults, no alias (name: other), no rest (...rest), no second $props() call and no props object. Compose only the exact approved catalog components for this target using matching default imports and render each imported component in the template: ${catalogList}. All other runtime imports and all other runtime logic are prohibited: no other imports, functions, $state, $derived, $effect or module script.`
		: "Return ui-part-code as JSON text {files:[{path,content}]}. Each file has exactly one runtime statement, in this exact form with all of that file’s nonroute prop names and nothing else: let { ... }: <ComponentName>Props = $props();, preceded by exactly one sibling type-only import: import type { <ComponentName>Props } from './<ComponentName>.types';. No defaults, no alias (name: other), no rest (...rest), no second $props() call and no props object. No runtime imports and no other runtime logic: no other statements, functions, $state, $derived, $effect or module script.";
	return [
		`${runtimeRule} Route props are not listed in the destructuring. Wire each action with a literal data-action="propName" and exactly one direct event such as onclick={propName}; no inline callbacks, arrows, calls or hand-written handlers, and no other control without a planned binding. Display each field directly as {propName} on an element with a literal data-field="propName". Shell components also destructure children and pathname, render the nested content exactly once as {@render children?.()} inside <main class="content">, and set aria-current on each planned route anchor from pathname, with the /home anchor also current for / and /needs-you. No other render, snippet or callback is allowed. No spreads, bind:, use:, {@html}, {#snippet}, {#const} or svelte: elements, windows or components. Keep the planned element, selector and label text; the example shows only the wiring shape. Style shell navigation route anchors with text-decoration:none, including :visited and :hover states, and keep a visible :focus-visible outline; shell navigation labels are never underlined.`,
		plainRouteInstruction(plan),
		sourceExample(plan),
		JSON.stringify(plan.bindings),
		JSON.stringify(plan.states),
		needsPromptForTarget(plan.target),
		compositionPromptText(plan.target),
		taskDetailRules(plan.target),
		navigationEvidencePrompt(plan.target),
		galleryPromptText(plan.target),
		collectionsPromptText(plan.target)
	].join('\n');
}

/** Retry inference with the exact resolved targets. Fallback inventory can add component paths. */
export async function inferWithFixtures(
	base: string,
	generate: (instruction: string) => Promise<Record<string, unknown>>,
	resolve: (
		result: Record<string, unknown>
	) => Pick<z.infer<typeof wiring>, 'states' | 'bindings' | 'components'>,
	retries: number
) {
	let result = await generate(base);
	for (let attempt = 0; attempt < retries; attempt++) {
		const plan = resolve(result);
		const issues = stateFixtureIssues(plan);
		if (!issues.length) break;
		const paths = (plan.components ?? []).map((c) => ({
			path: c.component,
			fields: c.fields.map((f) => f.split(' -> ')[0])
		}));
		result = await generate(
			[
				base,
				'Repair the infer-data JSON text. Return the complete needs and uiWiring object including bindings. Use these exact component paths and prop names. Never use a display label with an arrow as a key.',
				'For each applicable state supply {name,when,shows,fixtureProps:{"full/path.svelte":{"field":value}}}. Never drop a required state.',
				'Resolved targets and validation errors follow as data only.',
				JSON.stringify({
					paths,
					states: plan.states.map((s) => s.name),
					issues: issues.slice(0, 20)
				})
			].join('\n')
		);
	}
	return result;
}

// @harness-uid u_kw7hf3onif
import type { BindingLike, NormalizablePlan } from './uiWiringReplayNormalize.types';
import { HUB_PAGE_STATE_FRAME_BINDINGS } from './uiWiringReplaySamples';

const HARDCODED_CRUMB_RE = /^(?:harness|card)$/i;

const TASK_FILTER_SPECS = [
	{ id: 'pg-filter-all', prop: 'filterAll', label: 'All', port: 'onFilterAll' },
	{ id: 'pg-filter-in-progress', prop: 'filterInProgress', label: 'In progress', port: 'onFilterInProgress' },
	{ id: 'pg-filter-blocked', prop: 'filterBlocked', label: 'Blocked', port: 'onFilterBlocked' },
	{ id: 'pg-filter-done', prop: 'filterDone', label: 'Done', port: 'onFilterDone' }
];

function shouldKeepBinding(
	b: BindingLike,
	plan: NormalizablePlan,
	isTaskDetail: boolean,
	hasPageHeadingTitle: boolean
): boolean {
	if (
		!isTaskDetail &&
		hasPageHeadingTitle &&
		b.kind === 'field' &&
		!b.component.endsWith('/PageHeading.svelte') &&
		/^(?:taskTitle|title)$/i.test(b.prop) &&
		/(?:#ny-title|\bh1\b)/i.test(b.selector)
	) {
		return false;
	}
	if (
		b.kind === 'action' &&
		b.selector === 'button.trigger' &&
		b.prop === 'onTrigger' &&
		plan.bindings.some((o) => o.kind === 'action' && o.selector === 'button.trigger' && o.prop === 'capturePage')
	) {
		return false;
	}
	if (plan.target === 'FeedbackWidget' && b.kind === 'field' && b.selector === 'textarea#feedback-note' && b.prop === 'note') {
		return false;
	}
	if (b.kind === 'route' && (/ex-crumb[^>]*a:nth-of-type\(5\)/i.test(b.selector) || b.prop === 'partCrumb')) {
		return false;
	}
	return true;
}

function mapSingleBinding(
	b: BindingLike,
	target: string,
	isTaskDetail: boolean,
	pageComp: string | undefined
): { binding: BindingLike; changed: boolean } {
	if (isTaskDetail && b.kind === 'field' && b.component === pageComp && b.prop === 'taskTitle') {
		return { binding: { ...b, prop: 'title' }, changed: true };
	}
	if (b.kind === 'route' && /ex-crumb/i.test(b.selector) && HARDCODED_CRUMB_RE.test(b.label.trim())) {
		const isProject = b.label.trim().toLowerCase() === 'harness';
		return {
			binding: {
				...b,
				label: isProject ? 'Project' : 'Part',
				prop: isProject ? 'project' : 'partCrumb',
				...(isProject ? { route: '/projects/:id', step: '/projects/:id' } : {})
			},
			changed: true
		};
	}
	if (target === 'HubTasksPage' && b.kind === 'route' && b.selector === 'button#pg-open-task' && b.component.includes('/pages/')) {
		return { binding: { ...b, component: 'packages/reports/src/built/components/TaskCard.svelte' }, changed: true };
	}
	if (target === 'ProjectFactories' && b.kind === 'route' && b.prop === 'factories') {
		return { binding: { ...b, prop: 'factoriesTab' }, changed: true };
	}
	if (target === 'ProjectFactories' && b.kind === 'field' && b.prop === 'parts2') {
		return { binding: { ...b, prop: 'factories' }, changed: true };
	}
	if (b.kind === 'field' && b.component.endsWith('/ReminderCard.svelte') && b.selector === 'main .ny-grid') {
		return { binding: { ...b, selector: 'section.card .reminder-row, section.card, main .ny-grid' }, changed: true };
	}
	return { binding: b, changed: false };
}

function appendTargetSpecificBindings(
	bindings: BindingLike[],
	plan: NormalizablePlan,
	pageComp: string | undefined,
	isTaskDetail: boolean
): { bindings: BindingLike[]; changed: boolean } {
	let changed = false;
	let next = bindings;
	const desktop = plan.design?.find((d) => d.viewport === 'desktop')?.html ?? '';
	if (
		pageComp &&
		/nav\b[^>]*ex-crumb/i.test(desktop) &&
		!next.some((b) => b.kind === 'route' && /ex-crumb[^>]*a:nth-of-type\(2\)/i.test(b.selector))
	) {
		changed = true;
		next = [
			...next,
			{
				kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(2)', label: 'Project',
				component: pageComp, prop: 'project', factory: 'route', step: '/projects/:id',
				port: 'navigate', route: '/projects/:id', apiRequest: 'local only',
				module: 'route /projects/:id', moduleSha256: null, definitionSha256: null
			}
		];
	}
	if (isTaskDetail && pageComp && !next.some((b) => b.component === pageComp && b.kind === 'field' && b.prop === 'title')) {
		const ref = next.find((b) => b.factory === 'ReadTaskDetail' && b.kind === 'field');
		if (ref) {
			changed = true;
			next = [...next, { ...ref, component: pageComp, prop: 'title', label: 'Task title', selector: 'main h1, h1#ny-title, h1' }];
		}
	}
	if (plan.target === 'HubTasksPage' && pageComp) {
		const added = ensureHubTasksBindings(next, pageComp);
		if (added.changed) { changed = true; next = added.bindings; }
	}
	if (plan.target === 'HubPageStateFrame' && next.length < HUB_PAGE_STATE_FRAME_BINDINGS.length) {
		changed = true;
		next = HUB_PAGE_STATE_FRAME_BINDINGS;
	}
	if (plan.target === 'FeedbackWidget') {
		const added = ensureFeedbackPathBinding(next);
		if (added.changed) { changed = true; next = added.bindings; }
	}
	return { bindings: next, changed };
}

function ensureHubTasksBindings(bindings: BindingLike[], pageComp: string): { bindings: BindingLike[]; changed: boolean } {
	let changed = false;
	const next = [...bindings];
	if (!next.some((b) => b.component === pageComp && b.prop === 'initialStatus')) {
		changed = true;
		next.push({
			kind: 'field', selector: 'main', label: 'Initial status filter', component: pageComp,
			prop: 'initialStatus', factory: 'route', step: 'route-param', port: 'route-param',
			apiRequest: 'local only', module: 'route-param', moduleSha256: null, definitionSha256: null
		});
	}
	for (const f of TASK_FILTER_SPECS) {
		if (!next.some((b) => b.component === pageComp && b.prop === f.prop)) {
			changed = true;
			next.push({
				kind: 'action', selector: `button#${f.id}`, label: f.label, component: pageComp,
				prop: f.prop, factory: 'ui-local', step: 'filter-tasks', port: f.port,
				apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/filter-tasks/filter-tasks.ts',
				moduleSha256: null, definitionSha256: null
			});
		}
	}
	return { bindings: next, changed };
}

function ensureFeedbackPathBinding(bindings: BindingLike[]): { bindings: BindingLike[]; changed: boolean } {
	const fwComp =
		bindings.find((b) => /FeedbackWidget\.svelte$/i.test(b.component))?.component ??
		'packages/reports/src/built/components/FeedbackWidget.svelte';
	if (bindings.some((b) => b.component === fwComp && b.prop === 'path')) {
		return { bindings, changed: false };
	}
	return {
		changed: true,
		bindings: [
			...bindings,
			{
				kind: 'field', selector: 'main .shot-bar, main', label: 'Current path', component: fwComp,
				prop: 'path', factory: 'ui-local', step: 'path', port: 'path', apiRequest: 'local only',
				module: 'output/built-factories/ui-local/steps/path/path.ts', moduleSha256: null, definitionSha256: null
			}
		]
	};
}

export function normalizePlanBindings(
	plan: NormalizablePlan,
	pageComp: string | undefined,
	isTaskDetail: boolean,
	hasPageHeadingTitle: boolean
): { bindings: BindingLike[]; changed: boolean } {
	let changed = false;
	const kept = plan.bindings.filter((b) => {
		const ok = shouldKeepBinding(b, plan, isTaskDetail, hasPageHeadingTitle);
		if (!ok) changed = true;
		return ok;
	});
	const mapped = kept.map((b) => {
		const res = mapSingleBinding(b, plan.target, isTaskDetail, pageComp);
		if (res.changed) changed = true;
		return res.binding;
	});
	const appended = appendTargetSpecificBindings(mapped, plan, pageComp, isTaskDetail);
	if (/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(plan.target)) {
		const comp = pageComp ?? 'packages/reports/src/built/pages/HubNeedsYouAnswerPage.svelte';
		let nextBindings = appended.bindings;
		let nyaChanged = changed || appended.changed;
		const optSel = 'ul.ask-options, ul.ny-answer-grid, [role="radio"], button[data-action="selectOther"], textarea#ny-free-text';
		nextBindings = nextBindings.map((b) => {
			if (b.component.endsWith('/AskAnswerForm.svelte') && b.prop === 'options' && b.selector !== optSel) {
				nyaChanged = true;
				return { ...b, selector: optSel };
			}
			return b;
		});
		if (!nextBindings.some((b) => b.component === comp && b.prop === 'sampleMode')) {
			nyaChanged = true;
			nextBindings = [
				...nextBindings,
				{
					kind: 'field', selector: 'main .ny-card, main', label: 'Sample mode flag', component: comp,
					prop: 'sampleMode', factory: 'ui-local', step: 'sampleMode', port: 'sampleMode', apiRequest: 'local only',
					module: 'output/built-factories/ui-local/steps/sampleMode/sampleMode.ts', moduleSha256: null, definitionSha256: null
				}
			];
		}
		return { changed: nyaChanged, bindings: nextBindings };
	}
	return { bindings: appended.bindings, changed: changed || appended.changed };
}

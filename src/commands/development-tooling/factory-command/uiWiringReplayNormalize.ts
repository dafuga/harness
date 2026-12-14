// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildExplorerGallery } from '../../../../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import { designCoverageIssues } from './uiWiringDesignCoverage';
import { planStateReachIssues } from './factoryRunUiStateReach';
import { ensureExplorerPlanClean, explorerPlanIssues } from './uiWiringExplorerChecks';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { stripOutermostPageWrapperLayout } from './uiWiringPageWrapperLayout';
import { ensureRouteParamBindings, missingRouteParamIssues } from './uiWiringRouteParams';
import { missingPreviewAssetIssues } from './uiWiringSlotMap';
import { stateFixtureIssues } from './uiWiringStateFixtures';

type BindingLike = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
	module?: string;
	moduleSha256?: string | null;
	definitionSha256?: string | null;
};

type StateLike = {
	name: string;
	when?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
};

export type NormalizablePlan = {
	target: string;
	kind?: 'page' | 'component';
	bindings: BindingLike[];
	components?: Array<{ component: string; actions: string[]; fields: string[]; missingFactories: string[] }>;
	design?: Array<{ viewport: string; html: string; css: string }>;
	states: StateLike[];
	issues: string[];
};

const V12_SAMPLE_FACTORIES = [
	{
		id: 'ReadTasks',
		name: 'ReadTasks',
		title: 'Read tasks',
		summary: 'Reads live workspace tasks from GET /api/tasks.',
		plainSummary: 'Loads the workspace task list with live status and assignment.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 2,
		stepNames: ['read-tasks', 'format-status'],
		apiRequests: ['GET /api/tasks'],
		mockModes: ['live', 'sample'],
		consumerCount: 2,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'ReadAgents',
		name: 'ReadAgents',
		title: 'Read agents',
		summary: 'Reads active coding agents from GET /api/agents.',
		plainSummary: 'Shows which agents are running, idle, or waiting on a machine.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 2,
		stepNames: ['read-agents', 'join-hosts'],
		apiRequests: ['GET /api/agents'],
		mockModes: ['live', 'sample'],
		consumerCount: 2,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'SubmitFeedback',
		name: 'SubmitFeedback',
		title: 'Submit feedback',
		summary: 'Submits user feedback and cropped screenshot via POST /api/feedback.',
		plainSummary: 'Sends a note and cropped screenshot from the Hub top bar.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: null,
		mode: 'live',
		stepCount: 3,
		stepNames: ['validate-note', 'check-image', 'post-feedback'],
		apiRequests: ['POST /api/feedback'],
		mockModes: ['live', 'sample'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'UIPlanFactory',
		name: 'UIPlanFactory',
		title: 'UI plan factory',
		summary: 'Plans page sections, wiring bindings, slot maps, and fixture states.',
		plainSummary: 'Turns an approved design board into a typed wiring plan.',
		group: 'build-pipeline',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 8,
		stepNames: ['load-and-capture', 'infer-data', 'plan-sections', 'save-plan'],
		apiRequests: [],
		mockModes: ['live', 'mock'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'UIBuildFactory',
		name: 'UIBuildFactory',
		title: 'UI build factory',
		summary: 'Generates Svelte components, verifies wiring, and captures device proofs.',
		plainSummary: 'Builds verified Svelte parts from a pinned plan across desktop, tablet, and phone.',
		group: 'build-pipeline',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 6,
		stepNames: ['verify-plan', 'code-part', 'test-states', 'capture-proof'],
		apiRequests: [],
		mockModes: ['live', 'mock'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	}
];

const HARDCODED_CRUMB_RE = /^(?:harness|card)$/i;

/**
 * Post-proposal deterministic normalizer:
 * (1) Normalize hardcoded Explorer breadcrumb labels ("Harness" -> "Project", "Card" -> "Part")
 *     and ensure any missing positional breadcrumb route (nav.ex-crumb a:nth-of-type(2)) is bound.
 * (2) Drop duplicate page-level taskTitle/title field binding on main #ny-title / h1 when
 *     PageHeading.svelte already owns title.
 */
export function normalizeProposalPlan<T extends NormalizablePlan>(plan: T): { plan: T; changed: boolean } {
	let changed = false;
	const hasPageHeadingTitle = plan.bindings.some(
		(b) => b.kind === 'field' && b.component.endsWith('/PageHeading.svelte') && b.prop === 'title'
	);
	const pageComp = plan.bindings.find((b) => b.component.includes('/pages/'))?.component;

	const isTaskDetail = /^(?:Hub)?TaskDetail(?:Page)?$/i.test(plan.target);
	let bindings = plan.bindings
		.filter((b) => {
			if (
				!isTaskDetail &&
				hasPageHeadingTitle &&
				b.kind === 'field' &&
				!b.component.endsWith('/PageHeading.svelte') &&
				/^(?:taskTitle|title)$/i.test(b.prop) &&
				/(?:#ny-title|\bh1\b)/i.test(b.selector)
			) {
				changed = true;
				return false;
			}
			if (
				b.kind === 'action' &&
				b.selector === 'button.trigger' &&
				b.prop === 'onTrigger' &&
				plan.bindings.some((o) => o.kind === 'action' && o.selector === 'button.trigger' && o.prop === 'capturePage')
			) {
				changed = true;
				return false;
			}
			if (
				plan.target === 'FeedbackWidget' &&
				b.kind === 'field' &&
				b.selector === 'textarea#feedback-note' &&
				b.prop === 'note'
			) {
				changed = true;
				return false;
			}
			if (
				b.kind === 'route' &&
				(/ex-crumb[^>]*a:nth-of-type\(5\)/i.test(b.selector) || b.prop === 'partCrumb')
			) {
				changed = true;
				return false;
			}
			return true;
		})
		.map((b) => {
			if (isTaskDetail && b.kind === 'field' && b.component === pageComp && b.prop === 'taskTitle') {
				changed = true;
				return { ...b, prop: 'title' };
			}
			if (b.kind === 'route' && /ex-crumb/i.test(b.selector) && HARDCODED_CRUMB_RE.test(b.label.trim())) {
				changed = true;
				const isProject = b.label.trim().toLowerCase() === 'harness';
				return {
					...b,
					label: isProject ? 'Project' : 'Part',
					prop: isProject ? 'project' : 'partCrumb',
					...(isProject ? { route: '/projects/:id', step: '/projects/:id' } : {})
				};
			}
			if (plan.target === 'HubTasksPage' && b.kind === 'route' && b.selector === 'button#pg-open-task' && b.component.includes('/pages/')) {
				changed = true;
				return { ...b, component: 'packages/reports/src/built/components/TaskCard.svelte' };
			}
			if (plan.target === 'ProjectFactories' && b.kind === 'route' && b.prop === 'factories') {
				changed = true;
				return { ...b, prop: 'factoriesTab' };
			}
			if (plan.target === 'ProjectFactories' && b.kind === 'field' && b.prop === 'parts2') {
				changed = true;
				return { ...b, prop: 'factories' };
			}
			if (b.kind === 'field' && b.component.endsWith('/ReminderCard.svelte') && b.selector === 'main .ny-grid') {
				changed = true;
				return { ...b, selector: 'section.card .reminder-row, section.card, main .ny-grid' };
			}
			return b;
		});

	const desktop = plan.design?.find((d) => d.viewport === 'desktop')?.html ?? '';
	if (
		pageComp &&
		/nav\b[^>]*ex-crumb/i.test(desktop) &&
		!bindings.some((b) => b.kind === 'route' && /ex-crumb[^>]*a:nth-of-type\(2\)/i.test(b.selector))
	) {
		changed = true;
		bindings = [
			...bindings,
			{
				kind: 'route',
				selector: 'nav.ex-crumb a:nth-of-type(2)',
				label: 'Project',
				component: pageComp,
				prop: 'project',
				factory: 'route',
				step: '/projects/:id',
				port: 'navigate',
				route: '/projects/:id',
				apiRequest: 'local only',
				module: 'route /projects/:id',
				moduleSha256: null,
				definitionSha256: null
			}
		];
	}

	if (isTaskDetail && pageComp && !bindings.some((b) => b.component === pageComp && b.kind === 'field' && b.prop === 'title')) {
		const ref = bindings.find((b) => b.factory === 'ReadTaskDetail' && b.kind === 'field');
		if (ref) {
			changed = true;
			bindings = [
				...bindings,
				{
					...ref,
					component: pageComp,
					prop: 'title',
					label: 'Task title',
					selector: 'main h1, h1#ny-title, h1'
				}
			];
		}
	}
	if (
		plan.target === 'HubTasksPage' &&
		pageComp &&
		!bindings.some((b) => b.component === pageComp && b.prop === 'initialStatus')
	) {
		changed = true;
		bindings = [
			...bindings,
			{
				kind: 'field',
				selector: 'main',
				label: 'Initial status filter',
				component: pageComp,
				prop: 'initialStatus',
				factory: 'route',
				step: 'route-param',
				port: 'route-param',
				apiRequest: 'local only',
				module: 'route-param',
				moduleSha256: null,
				definitionSha256: null
			}
		];
	}

	if (plan.target === 'HubTasksPage' && pageComp) {
		const filterSpecs = [
			{ id: 'pg-filter-all', prop: 'filterAll', label: 'All', port: 'onFilterAll' },
			{ id: 'pg-filter-in-progress', prop: 'filterInProgress', label: 'In progress', port: 'onFilterInProgress' },
			{ id: 'pg-filter-blocked', prop: 'filterBlocked', label: 'Blocked', port: 'onFilterBlocked' },
			{ id: 'pg-filter-done', prop: 'filterDone', label: 'Done', port: 'onFilterDone' }
		];
		for (const f of filterSpecs) {
			if (!bindings.some((b) => b.component === pageComp && b.prop === f.prop)) {
				changed = true;
				bindings = [
					...bindings,
					{
						kind: 'action',
						selector: `button#${f.id}`,
						label: f.label,
						component: pageComp,
						prop: f.prop,
						factory: 'ui-local',
						step: 'filter-tasks',
						port: f.port,
						apiRequest: 'local only',
						module: 'output/built-factories/ui-local/steps/filter-tasks/filter-tasks.ts',
						moduleSha256: null,
						definitionSha256: null
					}
				];
			}
		}
		if (Array.isArray(plan.design)) {
			const filterBar =
				'<div class="ny-filters" role="group" aria-label="Filter tasks by status"><button id="pg-filter-all" type="button" aria-pressed="true">All</button><button id="pg-filter-in-progress" type="button" aria-pressed="false">In progress</button><button id="pg-filter-blocked" type="button" aria-pressed="false">Blocked</button><button id="pg-filter-done" type="button" aria-pressed="false">Done</button></div>';
			plan = {
				...plan,
				design: plan.design.map((vp) => {
					if (vp.html.includes('pg-filter-blocked')) return vp;
					changed = true;
					return {
						...vp,
						html: vp.html.replace(/<ul\b[^>]*class=["'][^"']*ny-grid/i, `${filterBar}$&`)
					};
				})
			};
		}
	}

	if (plan.target === 'HubPageStateFrame') {
		const comp = 'packages/reports/src/built/components/HubPageStateFrame.svelte';
		const canonicalBindings: BindingLike[] = [
			{ kind: 'field', selector: 'main h1', label: 'Page title', component: comp, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/title/title.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'field', selector: 'section.card', label: 'Frame status', component: comp, prop: 'status', factory: 'ui-local', step: 'status', port: 'status', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/status/status.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'field', selector: 'main', label: 'Has loaded data', component: comp, prop: 'hasData', factory: 'ui-local', step: 'has-data', port: 'hasData', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/has-data/has-data.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'field', selector: 'section.card p', label: 'Plain-word error message', component: comp, prop: 'errorMessage', factory: 'ui-local', step: 'error-message', port: 'errorMessage', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/error-message/error-message.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'field', selector: 'button.btn-retry', label: 'Retrying flag', component: comp, prop: 'retrying', factory: 'ui-local', step: 'retrying', port: 'retrying', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/retrying/retrying.ts', moduleSha256: null, definitionSha256: null },
			{ kind: 'action', selector: 'button.btn-retry', label: 'Try again', component: comp, prop: 'onRetry', factory: 'ui-local', step: 'retry', port: 'onRetry', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/retry/retry.ts', moduleSha256: null, definitionSha256: null }
		];
		if (bindings.length < canonicalBindings.length) {
			changed = true;
			bindings = canonicalBindings;
		}
	}

	if (plan.target === 'FeedbackWidget') {
		const fwComp =
			bindings.find((b) => /FeedbackWidget\.svelte$/i.test(b.component))?.component ??
			'packages/reports/src/built/components/FeedbackWidget.svelte';
		if (!bindings.some((b) => b.component === fwComp && b.prop === 'path')) {
			changed = true;
			bindings = [
				...bindings,
				{
					kind: 'field',
					selector: 'main .shot-bar, main',
					label: 'Current path',
					component: fwComp,
					prop: 'path',
					factory: 'ui-local',
					step: 'path',
					port: 'path',
					apiRequest: 'local only',
					module: 'output/built-factories/ui-local/steps/path/path.ts',
					moduleSha256: null,
					definitionSha256: null
				}
			];
		}
	}

	if (plan.target === 'ProjectFactoryDetail' && Array.isArray(plan.design)) {
		plan = {
			...plan,
			design: plan.design.map((vp) => {
				const html = vp.html
					.replace(
						/Reads the tasks for a project[^<]*/gi,
						'Builds a planned part from its approved design and wiring plan, checks every rule, and records the verification result.'
					)
					.replace(/[^.<>]*to produce the task list[^.<>]*\.?/gi, 'What runs, in order.')
					.replace(
						/How this factory behaves when sample data is used for preview\.?/gi,
						'How this factory behaves with sample data.'
					)
					.replace(
						/[^.<>]*sample tasks[^.<>]*\.?/gi,
						'In mock mode the same steps run on sample data, so the result can be checked without live data.'
					)
					.replace(/\s*Switch to live data to read the project tasks\.?/gi, '');
				if (html !== vp.html) changed = true;
				return { ...vp, html };
			})
		};
	}

	if (plan.target === 'ProjectComponentDetail' && Array.isArray(plan.design)) {
		plan = {
			...plan,
			design: plan.design.map((vp) => {
				const html = vp.html
					.replace(/The card destination[^<]*/gi, 'Output description from part.outputs.')
					.replace(/The card still renders[^<]*/gi, 'Declared error handling from part.errors.');
				if (html !== vp.html) changed = true;
				return { ...vp, html };
			})
		};
	}

	if (plan.target === 'FeedbackWidget' && Array.isArray(plan.design)) {
		plan = {
			...plan,
			design: plan.design.map((vp) => {
				const html = vp.html.replace(
					/(<button\b[^>]*class=(["'])[^"']*(?:trigger|topbar-trigger)[^"']*\2[^>]*?)\baria-label=(["'])[^"']*\3/gi,
					'$1aria-label="Feedback"'
				);
				const marker = '/* feedback-trigger-phone-640 */';
				const css = vp.css.includes(marker)
					? vp.css
					: `${vp.css}\n${marker}\n.shot img { object-fit: contain; object-position: top center; width: 100%; height: auto; display: block; }\n.badge, .shot-badge { white-space: nowrap; }\n@media (max-width: 640px) { button.trigger, button.topbar-trigger { width: 44px; height: 44px; min-width: 44px; min-height: 44px; padding: 0; justify-content: center; gap: 0; } button.trigger > span:not(.mark), button.topbar-trigger > span:not(.mark) { display: none; } section.sheet, [role="dialog"] { position: fixed; inset: auto 16px 16px 16px; width: calc(100vw - 32px); max-width: calc(100vw - 32px); max-height: calc(100dvh - 32px); display: flex; flex-direction: column; z-index: 60; } section.sheet .sheet-body, [role="dialog"] .sheet-body { overflow-y: auto; flex: 1 1 auto; min-height: 0; } section.sheet .actions, [role="dialog"] .actions { flex-shrink: 0; } }`;
				if (html !== vp.html || css !== vp.css) changed = true;
				return { ...vp, html, css };
			})
		};
	}

	if (plan.target === 'ChiefOfStaffWidget' && Array.isArray(plan.design)) {
		plan = {
			...plan,
			design: plan.design.map((vp) => {
				const html = vp.html.replace(
					/<section\s+class=(["'])cos-widget\1(?![^>]*\brole=)/gi,
					'<section class=$1cos-widget$1 role="dialog"'
				);
				if (html !== vp.html) changed = true;
				return { ...vp, html };
			})
		};
	}

	if (plan.kind !== 'component' && Array.isArray(plan.design)) {
		plan = {
			...plan,
			design: plan.design.map((vp) => {
				const { html: nextHtml, css: nextCss } = stripOutermostPageWrapperLayout(vp.html, vp.css, plan.target);
				if (nextHtml !== vp.html || nextCss !== vp.css) changed = true;
				return { ...vp, html: nextHtml, css: nextCss };
			})
		};
	}

	const isExplorerPartDetail = /^Project(?:Page|Component|Factory)Detail$/i.test(plan.target);
	let states: StateLike[];
	if (plan.target === 'HubPageStateFrame') {
		const comp = 'packages/reports/src/built/components/HubPageStateFrame.svelte';
		const canonicalStates = [
			{
				name: 'populated',
				when: 'Route data is ready (status="ready", hasData=true)',
				shows: 'Renders ONLY the route children (NO frame heading; child page owns its PageHeading)',
				fixtureProps: { [comp]: { title: 'Home', status: 'ready', hasData: true, errorMessage: null, retrying: false } }
			},
			{
				name: 'loading',
				when: 'Initial load with no data yet (status="loading", hasData=false)',
				shows: 'Dark #0d1a26 frame heading (only when !hasData) and one loading card showing only "Loading..." with skeleton (no chip)',
				fixtureProps: { [comp]: { title: 'Home', status: 'loading', hasData: false, errorMessage: null, retrying: false } }
			},
			{
				name: 'refreshing',
				when: 'Background refresh while previous data is already on screen (status="loading", hasData=true)',
				shows: 'Renders ONLY the existing route children (NO frame heading, no loading card)',
				fixtureProps: { [comp]: { title: 'Home', status: 'loading', hasData: true, errorMessage: null, retrying: false } }
			},
			{
				name: 'error',
				when: 'Initial load failed (status="error", hasData=false); user double-clicks Try again',
				shows: 'Dark #0d1a26 frame heading (!hasData) and one error card: "We could not load this page." (no status codes/URLs) + "Try again" button (1 onRetry call even on double click)',
				fixtureProps: { [comp]: { title: 'Home', status: 'error', hasData: false, errorMessage: 'We could not load this page.', retrying: false } },
				reach: {
					clicks: [{ selector: 'button.btn-retry', doubleClick: true }],
					action: { prop: 'onRetry', outcome: 'resolves' },
					expectedActionCalls: 1
				}
			},
			{
				name: 'offline',
				when: 'Device is offline (status="offline", hasData=false); user clicks Try again',
				shows: 'Dark #0d1a26 frame heading (!hasData) and one offline card: "You are offline. Pages you already opened stay readable." + "Try again" (with hasData=true: children stay + one thin line, no card, no heading)',
				fixtureProps: { [comp]: { title: 'Home', status: 'offline', hasData: false, errorMessage: null, retrying: false } },
				reach: {
					clicks: [{ selector: 'button.btn-retry' }],
					action: { prop: 'onRetry', outcome: 'resolves' },
					expectedActionCalls: 1
				}
			},
			{
				name: 'disabled',
				when: 'Retry request is in flight (status="error", hasData=false, retrying=true)',
				shows: 'Dark #0d1a26 frame heading (!hasData) and one error card: "We could not load this page." with disabled "Trying..." button (aria-disabled="true")',
				fixtureProps: { [comp]: { title: 'Home', status: 'error', hasData: false, errorMessage: 'We could not load this page.', retrying: true } }
			},
			{ name: 'empty', notApplicable: 'Empty collection/null-record state is owned by the child page rendered inside HubPageStateFrame' },
			{ name: 'pending approval', notApplicable: 'Approval state is owned by pages with approval workflows (e.g. Vault, NeedsYouAnswer)' }
		] as StateLike[];
		if (JSON.stringify(plan.states) !== JSON.stringify(canonicalStates)) changed = true;
		states = canonicalStates;
	} else if (isFeedbackWidgetTarget(plan.target)) {
		const canonical = feedbackWidgetStates() as StateLike[];
		if (JSON.stringify(plan.states) !== JSON.stringify(canonical)) changed = true;
		states = canonical;
	} else {
		states = plan.states.map((st) => {
			let next = st;
			if (plan.target === 'HubSettingsPage' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const cur = next.fixtureProps[pageComp];
				const updated = {
					...cur,
					session: {
						configured: true,
						clientId: 'hub-client',
						actor: { id: 'user-1', name: 'Sam Example', email: 'sam@example.com', role: 'owner' }
					},
					devices: [{ id: 'device-1', name: 'Studio Mac', lastSeenAt: '2026-12-13T09:00:00.000Z' }],
					computers: [{ hostId: 'host-1', name: 'Studio Mac', online: true }],
					quota: [
						{
							id: 'quota-claude-example',
							provider: 'Claude',
							plan: 'Max',
							account: 'Sam Example',
							readAt: '2026-12-13T09:00:00.000Z',
							limits: [{ label: 'Session', remainingPercent: 71, resetAt: '2026-12-13T14:00:00.000Z' }],
							history: [],
							agents: []
						}
					],
					projects: [
						{
							id: 'project-1',
							name: 'Example Project',
							role: 'owner',
							collaborationCommit: 'abc1234',
							sourceRepository: 'example/repo',
							createdAt: '2026-12-01T09:00:00.000Z',
							ownerId: 'owner-1'
						}
					]
				};
				const wanted = 'Full-width card (width:100%, max-width:880px), Account with Sign out wired to SignOut, Usage showing Claude: 71% left, separate name/status/time columns (timeLabel + explicit status map), one empty sentence per section';
				changed = true;
				next = { ...next, shows: wanted, fixtureProps: { ...next.fixtureProps, [pageComp]: updated } };
			} else if (plan.target === 'HubSettingsPage' && st.name === 'empty' && !st.notApplicable) {
				const wanted = 'PageHeading title Settings, Account with Sign out, and one empty sentence per section ("No linked devices yet.", "No linked computers yet.", "No usage data yet.", "No projects yet.")';
				if (st.shows !== wanted) {
					changed = true;
					next = { ...next, shows: wanted };
				}
			}
			if (plan.target === 'HubTasksPage' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const mixedTasks = [
					{
						id: 'task-1',
						title: 'Restore workspace bridge',
						status: 'blocked',
						project: 'Example Project',
						assignedAgent: 'Sam Example',
						assignedAt: '2026-12-13T09:00:00.000Z',
						updatedAt: '2026-12-13T10:00:00.000Z',
						syncedAt: '2026-12-13T10:05:00.000Z'
					},
					{
						id: 'task-2',
						title: 'Check tablet layout',
						status: 'running',
						project: 'Example Project',
						assignedAgent: 'Alex Rivera',
						assignedAt: '2026-12-13T11:00:00.000Z',
						updatedAt: '2026-12-13T12:00:00.000Z',
						syncedAt: '2026-12-13T12:05:00.000Z'
					}
				];
				const cardKey = 'packages/reports/src/built/components/TaskCard.svelte';
				if (st.name === 'populated') {
					changed = true;
					next = {
						...next,
						shows: 'PageHeading title Tasks, status filter (All / In progress / Blocked / Done, initialStatus default all), and TaskCards with explicit status map and Open task link; one empty sentence per filter when empty',
						fixtureProps: {
							...next.fixtureProps,
							[pageComp]: { ...next.fixtureProps[pageComp], tasks: mixedTasks, initialStatus: 'all' },
							...(next.fixtureProps[cardKey] ? { [cardKey]: { task: mixedTasks[0] } } : {})
						}
					};
				} else if (st.name === 'empty') {
					changed = true;
					next = {
						...next,
						fixtureProps: {
							...next.fixtureProps,
							[pageComp]: { ...next.fixtureProps[pageComp], tasks: [], initialStatus: 'all' }
						}
					};
				}
			}
			if (plan.target === 'ProjectFactories' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const curPage = { ...next.fixtureProps[pageComp] };
				if ('parts2' in curPage) delete curPage.parts2;
				if (st.name === 'populated') {
					curPage.factories = V12_SAMPLE_FACTORIES;
					const wanted = 'Two groups "Hub operations" and "Build pipeline" with count each; square tiles with title, plainSummary, optional preview.thumbUrl or quiet step names (never "No screenshot yet") linking to detail';
					changed = true;
					next = { ...next, shows: wanted, fixtureProps: { ...next.fixtureProps, [pageComp]: curPage } };
				} else if (st.name === 'empty') {
					curPage.factories = [];
					changed = true;
					next = { ...next, fixtureProps: { ...next.fixtureProps, [pageComp]: curPage } };
				}
			} else if (plan.target === 'ProjectFactoryDetail' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const curPart = next.fixtureProps[pageComp].part as Record<string, unknown> | null | undefined;
				if (curPart && typeof curPart === 'object') {
					const updatedPart = {
						...curPart,
						id: 'BuildFactory',
						name: 'BuildFactory',
						title: 'Build factory',
						summary: 'Builds verified modules from an approved plan.',
						plainSummary: 'Builds verified modules from an approved plan.',
						group: 'build-pipeline',
						status: 'built',
						stepNames: ['verify-plan', 'code-part', 'test-states'],
						steps: [
							{
								id: 'verify-plan',
								name: 'Verify plan',
								status: 'passed',
								inputs: ['projectId', 'approvedPlan', 'designSpec'],
								outputs: ['verifiedWiring', 'slotMap'],
								apiRequest: 'GET /api/projects/:projectId/parts/:partId',
								placement: 'Build preflight'
							},
							{
								id: 'code-part',
								name: 'Code part',
								status: 'passed',
								inputs: ['verifiedWiring', 'slotMap'],
								outputs: ['builtComponent', 'verificationReceipt'],
								apiRequest: null,
								placement: 'packages/reports/src/built'
							},
							{
								id: 'test-states',
								name: 'Test states',
								status: 'passed',
								inputs: ['builtComponent'],
								outputs: [],
								apiRequest: null,
								placement: null
							}
						],
						latestRun: { status: 'passed', ranAt: '2026-12-13T18:42:00.000Z' },
						preview: {
							scenario: 'plan-sheet',
							state: 'plan-sheet',
							viewport: 'sheet',
							thumbUrl: '/part-previews/sample-factory-thumb.webp',
							fullUrl: '/part-previews/sample-factory-full.webp'
						}
					};
					const wanted = 'Capitalized "Built" pill once (green), own preview omitted when null, no empty cells ("Not recorded"), "Passed" once + timeLabel, neutral Steps/Mock copy, left edge x=52';
					const phKey = 'packages/reports/src/built/components/PageHeading.svelte';
					changed = true;
					next = {
						...next,
						shows: wanted,
						fixtureProps: {
							...next.fixtureProps,
							[pageComp]: { ...next.fixtureProps[pageComp], part: updatedPart },
							...(next.fixtureProps[phKey] ? { [phKey]: { ...next.fixtureProps[phKey], title: 'Build factory' } } : {})
						}
					};
				}
			}
			if (/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(plan.target) && !st.notApplicable && next.fixtureProps) {
				const formKey = 'packages/reports/src/built/components/AskAnswerForm.svelte';
				const formProps = next.fixtureProps[formKey];
				if (formProps && Array.isArray(formProps.options) && formProps.options.length === 1) {
					const first = formProps.options[0] as Record<string, unknown> | undefined;
					if (first && typeof first === 'object' && Array.isArray(first.options) && first.options.length > 0) {
						changed = true;
						next = {
							...next,
							fixtureProps: {
								...next.fixtureProps,
								[formKey]: { ...formProps, options: first.options }
							}
						};
					}
				}
			}
			if (plan.target === 'HubVaultPage' && st.name === 'pending approval') {
				const pop = plan.states.find((s) => s.name === 'populated');
				if (pop?.fixtureProps) {
					changed = true;
					next = {
						name: 'pending approval',
						when: 'Pending tab active with approval requests waiting for user decision',
						shows: 'Pending filter selected (aria-pressed="true"), showing pending VaultRequestCards with amber pending badge and requested time via timeLabel',
						fixtureProps: pop.fixtureProps,
						reach: { clicks: [{ selector: 'button#pg-pending' }] }
					} as StateLike;
				}
			}
			if (plan.target === 'HubSettingsPage' && st.name === 'disabled' && pageComp) {
				const pop = plan.states.find((s) => s.name === 'populated');
				if (pop?.fixtureProps?.[pageComp]) {
					changed = true;
					next = {
						name: 'disabled',
						when: 'Hub is running in Sample mode (Sign out disabled)',
						shows: 'PageHeading title Settings, Sample mode notice ("Sample mode: Sign out is disabled."), and button#pg-sign-out disabled',
						fixtureProps: {
							...pop.fixtureProps,
							[pageComp]: {
								...pop.fixtureProps[pageComp],
								session: { configured: false, clientId: null, actor: null }
							}
						}
					};
				}
			}
			if (plan.target === 'ChiefOfStaffWidget' && (st.name === 'loading' || st.name === 'error')) {
				const pop = plan.states.find((s) => s.name === 'populated');
				const cosComp = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
				if (pop?.fixtureProps?.[cosComp]) {
					changed = true;
					if (st.name === 'loading') {
						next = {
							name: 'loading',
							when: 'Initial load of computers, messages, and session before first data arrives',
							shows: 'Calm loading status ("Loading Chief of Staff…") with composer disabled until ready; never wipes existing messages on refresh',
							fixtureProps: {
								...pop.fixtureProps,
								[cosComp]: {
									...pop.fixtureProps[cosComp],
									computers: [],
									messages: [],
									draft: '',
									session: { actor: null, configured: false, clientId: null, emailProof: null }
								}
							}
						};
					} else {
						next = {
							name: 'error',
							when: 'Reading computers or chat history fails',
							shows: 'Plain-word error notice ("Could not load chat right now. Try again in a moment.") without status codes or URLs; composer stays safe',
							fixtureProps: {
								...pop.fixtureProps,
								[cosComp]: { ...pop.fixtureProps[cosComp], computers: [], messages: [], draft: 'Checking status' }
							}
						};
					}
				}
			}
			if (plan.target === 'HubAgentsPage' && st.name === 'populated' && !st.notApplicable) {
				const wanted = 'Centred grid on tablet/phone (1 column at 390px), status line with space both sides of dot ("Active · Primary Mac"), >=12px gap before task title, and Open chat button';
				if (st.shows !== wanted) {
					changed = true;
					next = { ...next, shows: wanted };
				}
			}
			if (plan.target === 'ChiefOfStaffWidget' && st.name === 'populated' && !st.notApplicable) {
				const wanted = 'Status dot green ONLY when computer is online (red/grey when offline), day divider ("Today", "Dec 13") never time, and empty draft composer';
				if (st.shows !== wanted) {
					changed = true;
					next = { ...next, shows: wanted };
				}
			}
			if (plan.target === 'HubProjectsPage' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const list = next.fixtureProps[pageComp].projects as Array<Record<string, unknown>> | undefined;
				if (Array.isArray(list) && list.length > 0) {
					const nextList = list.map((proj, idx) => ({
						...proj,
						preview:
							idx === 0
								? { thumbUrl: '/part-previews/sample-page-thumb.webp', fullUrl: '/part-previews/sample-page-full.webp' }
								: null
					}));
					const cardKey = 'packages/reports/src/built/components/ProjectCard.svelte';
					changed = true;
					next = {
						...next,
						shows: 'Left-aligned PageHeading and ProjectCards with preview.thumbUrl from ListProjects (first accepted page in partPreviewManifest; null -> quiet project initials, never "No screenshot yet"), Created via timeLabel, Open project in card',
						fixtureProps: {
							...next.fixtureProps,
							[pageComp]: { ...next.fixtureProps[pageComp], projects: nextList },
							...(next.fixtureProps[cardKey] ? { [cardKey]: { project: nextList[0] } } : {})
						}
					};
				}
			}
			if (plan.target === 'HubPlansPage' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				if (st.name === 'empty') {
					const wanted = 'PageHeading title Plans and a visible sentence "No plans yet", with no plan cards';
					if (st.shows !== wanted) {
						changed = true;
						next = { ...next, shows: wanted };
					}
				} else if (st.name === 'populated') {
					const list = next.fixtureProps[pageComp].plans as Array<Record<string, unknown>> | undefined;
					if (Array.isArray(list) && list.length > 0) {
						const fixDates = (p: Record<string, unknown>) => ({
							...p,
							updatedAt: typeof p.updatedAt === 'string' && !/^\d{4}-\d{2}-\d{2}T/.test(p.updatedAt) ? '2026-12-13T09:00:00.000Z' : p.updatedAt,
							syncedAt: typeof p.syncedAt === 'string' && !/^\d{4}-\d{2}-\d{2}T/.test(p.syncedAt) ? '2026-12-13T09:02:00.000Z' : p.syncedAt
						});
						const nextList = list.map(fixDates);
						const cardKey = 'packages/reports/src/built/components/PlanCard.svelte';
						changed = true;
						next = {
							...next,
							fixtureProps: {
								...next.fixtureProps,
								[pageComp]: { ...next.fixtureProps[pageComp], plans: nextList },
								...(next.fixtureProps[cardKey] ? { [cardKey]: { plan: nextList[0] } } : {})
							}
						};
					}
				}
			}
			if (plan.target === 'ProjectPages' && st.name === 'empty' && !st.notApplicable) {
				const wanted = 'Left-aligned PageHeading, breadcrumb, tabs, and empty-state notice ("No pages yet") aligned to the same content container left/right edges (never off-centre)';
				if (st.shows !== wanted) {
					changed = true;
					next = { ...next, shows: wanted };
				}
			}
			if (plan.target === 'ProjectParts' && st.name === 'populated' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const ov = next.fixtureProps[pageComp].overview as { changedParts?: Array<Record<string, unknown>> } | undefined;
				if (ov && Array.isArray(ov.changedParts) && ov.changedParts.length > 0) {
					const total = ov.changedParts.length;
					const nextParts = ov.changedParts.map((row, idx) => {
						if (total > 1 && idx === total - 1) return { ...row, preview: null };
						const kind = String(row.kind ?? '').toLowerCase();
						const prefix = kind.includes('factor') ? 'sample-factory' : kind.includes('component') ? 'sample-card' : 'sample-page';
						return {
							...row,
							preview: {
								scenario: 'populated',
								state: 'populated',
								viewport: 'desktop',
								thumbUrl: `/part-previews/${prefix}-thumb.webp`,
								fullUrl: `/part-previews/${prefix}-full.webp`
							}
						};
					});
					changed = true;
					next = {
						...next,
						fixtureProps: {
							...next.fixtureProps,
							[pageComp]: { ...next.fixtureProps[pageComp], overview: { ...ov, changedParts: nextParts } }
						}
					};
				}
			}
			if (/^Project(?:Page|Component)Detail$/i.test(plan.target) && st.name !== 'empty' && !st.notApplicable && pageComp && next.fixtureProps?.[pageComp]) {
				const isComp = /Component/i.test(plan.target);
				const imgUrl = isComp ? '/part-previews/sample-card-full.webp' : '/part-previews/sample-page-full.webp';
				const declaredStates = isComp
					? [
							{ scenarioId: 'sc-1', id: 'populated', title: 'Populated', coverage: 'verified' },
							{ scenarioId: 'sc-1', id: 'empty', title: 'Empty', coverage: 'declared' }
						]
					: [
							{ scenarioId: 'sc-1', id: 'populated', title: 'Populated', coverage: 'verified' },
							{ scenarioId: 'sc-1', id: 'empty', title: 'Empty', coverage: 'declared' },
							{ scenarioId: 'sc-1', id: 'loading', title: 'Loading', coverage: 'declared' },
							{ scenarioId: 'sc-1', id: 'error', title: 'Error', coverage: 'declared' }
						];
				const galleryItems = buildExplorerGallery({
					states: declaredStates.slice(0, 2).map((s) => ({ id: s.id, title: s.title })),
					captures: [
						{ state: 'populated', viewport: 'desktop', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' },
						{ state: 'populated', viewport: 'tablet', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' },
						{ state: 'populated', viewport: 'phone', url: imgUrl, build: 'v12', capturedAt: 'Dec 13, 09:00' }
					]
				}).map((item) => (item.missing ? item : { ...item, rawCapturedAt: '2026-12-13T09:00:00.000Z' }));
				const curPart = (next.fixtureProps[pageComp].part ?? {}) as Record<string, unknown>;
				const nextPart: Record<string, unknown> = {
					...curPart,
					states: declaredStates,
					gallery: galleryItems,
					...(isComp
						? {
								outputs: [
									{ name: 'card', type: 'element', description: 'Rendered card container with header, body, and optional footer.' },
									{ name: 'link', type: null, description: null },
									{ name: 'statusBadge', type: 'element', description: 'Status indicator pill reflecting the current lifecycle state.' },
									{ name: 'actionSlot', type: 'snippet', description: 'Optional trailing action button or route link.' }
								]
							}
						: { composition: { level: 'page', uses: ['PageHeading', 'ExplorerCaptureGallery', 'HubPageStateFrame'] } })
				};
				const galKey = 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
				const note = isComp
					? 'Single Screenshots heading (ExplorerCaptureGallery); missing output type/description shows "Not described"; long output lists wrap cleanly; compact no-captures notice with no large gap'
					: 'Single Screenshots heading (ExplorerCaptureGallery: object-position:top, full width visible, one-line caption, capitalized Desktop/Tablet/Phone); real part.composition.level; Declared states once';
				changed = true;
				next = {
					...next,
					...(st.name === 'populated' ? { shows: note } : {}),
					fixtureProps: {
						...next.fixtureProps,
						[pageComp]: { ...next.fixtureProps[pageComp], part: nextPart },
						...(next.fixtureProps[galKey] ? { [galKey]: { items: galleryItems } } : {})
					}
				};
			}
			if (isExplorerPartDetail && st.name === 'empty' && !st.notApplicable) {
				const wanted = 'PageHeading title "Part not found" with at least 24px gap to the notice box below, breadcrumb and tabs intact, and no sample card';
				const nextFp = { ...(next.fixtureProps ?? {}) };
				let fpChanged = false;
				const phKey = 'packages/reports/src/built/components/PageHeading.svelte';
				if (nextFp[phKey]?.title !== 'Part not found') {
					nextFp[phKey] = { ...(nextFp[phKey] ?? {}), title: 'Part not found' };
					fpChanged = true;
				}
				if (pageComp && nextFp[pageComp] && nextFp[pageComp].part !== null) {
					nextFp[pageComp] = { ...nextFp[pageComp], part: null };
					fpChanged = true;
				}
				if (st.shows !== wanted || fpChanged) {
					changed = true;
					next = { ...next, shows: wanted, fixtureProps: nextFp };
				}
			} else if (isTaskDetail && st.name === 'empty' && !st.notApplicable) {
				const wanted = 'PageHeading title "Task not found" (once), notice box containing only "It may have been removed or the link is wrong." and a link back to /tasks, with no blank data card';
				const nextFp = { ...(next.fixtureProps ?? {}) };
				let fpChanged = false;
				if (pageComp && nextFp[pageComp] && nextFp[pageComp].title !== null) {
					nextFp[pageComp] = { ...nextFp[pageComp], title: null };
					fpChanged = true;
				}
				if (st.shows !== wanted || fpChanged) {
					changed = true;
					next = { ...next, shows: wanted, ...(fpChanged ? { fixtureProps: nextFp } : {}) };
				}
			} else if (isTaskDetail && st.name === 'populated' && !st.notApplicable) {
				const wanted = 'Heading aligned with full-width card (pill under title at 390px), project eyebrow above h1, no 42px glyph, avatar with 2-letter initials beside agent name, Started time, Current work, "Latest note" label, Tasks link, and Open chat button';
				const nextFp = { ...(next.fixtureProps ?? {}) };
				let fpChanged = false;
				const phTitle = nextFp['packages/reports/src/built/components/PageHeading.svelte']?.title;
				if (pageComp && nextFp[pageComp] && typeof phTitle === 'string' && phTitle.trim() && nextFp[pageComp].title !== phTitle) {
					nextFp[pageComp] = { ...nextFp[pageComp], title: phTitle };
					fpChanged = true;
				}
				if (st.shows !== wanted || fpChanged) {
					changed = true;
					next = { ...next, shows: wanted, ...(fpChanged ? { fixtureProps: nextFp } : {}) };
				}
			}
			if (!hasPageHeadingTitle || !next.fixtureProps || !pageComp || !next.fixtureProps[pageComp]) return next;
			if (!('taskTitle' in next.fixtureProps[pageComp])) return next;
			changed = true;
			const nextPageProps = { ...next.fixtureProps[pageComp] };
			delete nextPageProps.taskTitle;
			return { ...next, fixtureProps: { ...next.fixtureProps, [pageComp]: nextPageProps } };
		});
	}

	if (plan.target === 'HubTasksPage' && pageComp) {
		const pop = states.find((s) => s.name === 'populated');
		if (pop?.fixtureProps?.[pageComp]) {
			const clickStates = [
				{
					name: 'blocked',
					when: 'Route opens /tasks?status=blocked (initialStatus="blocked") with both blocked and running tasks present',
					shows: 'Status filter Blocked active; renders only the blocked TaskCard ("Restore workspace bridge") and hides running tasks; empty blocked filter shows "No blocked tasks"',
					fixtureProps: {
						...pop.fixtureProps,
						[pageComp]: { ...pop.fixtureProps[pageComp], initialStatus: 'blocked' }
					}
				},
				{
					name: 'filterBlocked',
					when: 'Starting at All, user clicks Blocked filter button (button#pg-filter-blocked)',
					shows: 'Blocked button has aria-pressed="true"; only the blocked TaskCard ("Restore workspace bridge") is shown',
					fixtureProps: pop.fixtureProps,
					reach: { clicks: [{ selector: 'button#pg-filter-blocked' }] }
				},
				{
					name: 'filterAll',
					when: 'Starting at All, user clicks Blocked and then clicks All filter button (button#pg-filter-all)',
					shows: 'All button has aria-pressed="true"; both blocked and running TaskCards are shown',
					fixtureProps: pop.fixtureProps,
					reach: { clicks: [{ selector: 'button#pg-filter-blocked' }, { selector: 'button#pg-filter-all' }] }
				},
				{
					name: 'filterDone',
					when: 'Starting at All, user clicks Done filter button (button#pg-filter-done) when no tasks are done',
					shows: 'Done button has aria-pressed="true"; shows "No done tasks" with no TaskCards',
					fixtureProps: pop.fixtureProps,
					reach: { clicks: [{ selector: 'button#pg-filter-done' }] }
				}
			];
			for (const cs of clickStates) {
				if (!states.some((s) => s.name === cs.name)) {
					changed = true;
					states.push(cs as StateLike);
				}
			}
		}
	}

	if (plan.target === 'ChiefOfStaffWidget') {
		const pop = states.find((s) => s.name === 'populated' && !s.notApplicable && s.fixtureProps);
		if (pop?.fixtureProps && !states.some((s) => s.name === 'escapeCloses')) {
			changed = true;
			states.push({
				name: 'escapeCloses',
				when: 'User presses Escape inside the open Chief of Staff chat dialog',
				shows: 'Pressing Escape closes the Chief of Staff chat (calls close() once) and returns focus to the button that opened it',
				fixtureProps: pop.fixtureProps,
				reach: {
					clicks: [{ selector: 'textarea.cos-composer-input', press: 'Escape' }],
					actions: [{ prop: 'close', outcome: 'resolves', expectedCalls: 1 }]
				}
			} as StateLike);
		}
	}

	const cleaned = ensureExplorerPlanClean({ ...plan, bindings, states });
	const withParams = ensureRouteParamBindings(cleaned.plan);
	const mergedChanged = changed || cleaned.changed || withParams.changed;
	const finalPlan = withParams.plan as T;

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
	return { plan: finalPlan, changed: mergedChanged };
}

const MISSING_PREVIEW_RE = /\/part-previews\/([A-Za-z0-9._-]+\.(?:webp|png|jpe?g))/g;

const IMAGE_URL_KEYS = new Set(['url', 'src', 'thumbUrl', 'fullUrl', 'image']);

function repairMissingPreviewUrls<T>(value: T, target: string, root: string): { value: T; changed: boolean } {
	const staticRoot = join(root, 'packages', 'hub', 'static');
	const staticDir = join(staticRoot, 'part-previews');
	if (!existsSync(staticDir)) return { value, changed: false };
	const isCard = /Component/i.test(target);
	const isFactory = /Factor/i.test(target);
	const prefix = isFactory ? 'sample-factory' : isCard ? 'sample-card' : 'sample-page';
	const dims = isCard ? { width: 770, height: 770 } : { width: 584, height: 428 };
	const thumbUrl = `/part-previews/${prefix}-thumb.webp`;
	const fullUrl = `/part-previews/${prefix}-full.webp`;
	let changed = false;

	const walk = (node: unknown): unknown => {
		if (!node || typeof node !== 'object') return node;
		if (Array.isArray(node)) return node.map(walk);
		const obj = node as Record<string, unknown>;
		const out: Record<string, unknown> = {};
		let repairedImage = false;
		for (const [k, v] of Object.entries(obj)) {
			if (IMAGE_URL_KEYS.has(k) && typeof v === 'string' && v.trim() && !/^data:image\//i.test(v)) {
				const rel = v.trim().replace(/^\/+/, '');
				if (!v.startsWith('/') || !existsSync(join(staticRoot, rel))) {
					changed = true;
					repairedImage = true;
					out[k] = k === 'thumbUrl' || v.includes('-thumb.') ? thumbUrl : fullUrl;
					continue;
				}
			}
			out[k] = walk(v);
		}
		if (repairedImage && !('width' in out) && !('height' in out)) {
			out.width = dims.width;
			out.height = dims.height;
		}
		if (
			typeof out.scenario === 'string' &&
			typeof out.viewport === 'string' &&
			!('thumbUrl' in out) &&
			!('url' in out) &&
			!('fullUrl' in out)
		) {
			changed = true;
			out.thumbUrl = thumbUrl;
			out.fullUrl = fullUrl;
		}
		return out;
	};

	const walked = walk(value) as T;
	return changed ? { value: walked, changed: true } : { value, changed: false };
}

/** Replay normalization and all plan checks on a stored run folder with an honest receipt entry. */
export function replayNormalizePlanRun(runDir: string, root: string): { ok: boolean; issues: string[] } {
	const wiringPath = join(runDir, 'ui-wiring.json');
	const planPath = join(runDir, 'plan.json');
	const receiptPath = join(runDir, 'run-receipt.json');
	const stored = JSON.parse(readFileSync(wiringPath, 'utf8')) as NormalizablePlan;
	const { plan } = normalizeProposalPlan(stored);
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

	if (existsSync(planPath)) {
		const planDoc = JSON.parse(readFileSync(planPath, 'utf8')) as Record<string, unknown>;
		planDoc.uiWiring = plan;
		if ((!Array.isArray(planDoc.parts) || planDoc.parts.length === 0) && plan.target) {
			planDoc.parts = [plan.target];
		}
		if ((!Array.isArray(planDoc.sections) || planDoc.sections.length === 0) && plan.target) {
			const compPath =
				plan.bindings.find((b) => b.component.endsWith(`/${plan.target}.svelte`))?.component ??
				plan.bindings[0]?.component ??
				`packages/reports/src/built/components/${plan.target}.svelte`;
			const owned = plan.bindings.filter((b) => b.component === compPath);
			const lines = [
				plan.target,
				...owned.map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
				`States: ${plan.states.map((s) => s.name).join(', ')}`
			];
			planDoc.sections = [
				{
					id: plan.target,
					componentName: plan.target,
					path: compPath,
					content: lines.join('\n'),
					sharedDependencies: []
				}
			];
		}
		if (Array.isArray(planDoc.sections)) {
			planDoc.sections = (planDoc.sections as Array<Record<string, unknown>>).map((sec) => {
				const secPath = String(sec.path ?? '');
				const owned = plan.bindings.filter((b) => b.component === secPath);
				if (!owned.length) return sec;
				const lines = [
					String(sec.componentName ?? plan.target),
					...owned.filter((b) => b.kind === 'field').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
					...owned.filter((b) => b.kind === 'route').map((b) => `${b.prop} -> route ${b.route ?? b.step}`),
					...owned.filter((b) => b.kind === 'action').map((b) => `${b.prop} -> ${b.factory}.${b.step}`),
					`States: ${plan.states.map((s) => s.name).join(', ')}`
				];
				return { ...sec, content: lines.join('\n') };
			});
		}
		writeFileSync(planPath, JSON.stringify(planDoc, null, 2) + '\n', 'utf8');
	}

	if (existsSync(receiptPath)) {
		const receipt = JSON.parse(readFileSync(receiptPath, 'utf8')) as {
			status?: string;
			steps?: Array<Record<string, unknown>>;
			uiWiring?: { issues?: string[] };
		};
		const step = {
			stepId: 'normalize-stored-proposal',
			status: plan.issues.length === 0 ? 'passed' : 'failed',
			attempts: 1,
			costUsd: 0,
			note: 'normalised from stored proposal',
			issues: plan.issues
		};
		receipt.steps = [...(receipt.steps ?? []).filter((s) => s.stepId !== 'normalize-stored-proposal'), step];
		if (receipt.uiWiring) receipt.uiWiring.issues = plan.issues;
		const allStepsPassed = receipt.steps.every((s) => s.status === 'passed' || s.status === 'skipped');
		receipt.status = plan.issues.length === 0 && allStepsPassed ? 'passed' : 'failed';
		writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n', 'utf8');
	}
	return { ok: plan.issues.length === 0, issues: plan.issues };
}

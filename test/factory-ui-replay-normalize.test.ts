import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import {
	normalizeProposalPlan,
	replayNormalizePlanRun,
	type NormalizablePlan
} from '../src/commands/development-tooling/factory-command/uiWiringReplayNormalize';
import { coverage } from '../src/commands/development-tooling/factory-command/uiWiringPlan';

describe('normalizeProposalPlan and replayNormalizePlanRun', () => {
	test('normalizes hardcoded Explorer crumb labels Harness/Card, binds missing crumb, and passes design coverage', () => {
		const dir = mkdtempSync(join(tmpdir(), 'replay-norm-'));
		try {
			const plan: NormalizablePlan = {
				target: 'ProjectComponentDetail',
				kind: 'page',
				bindings: [
					{ kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(1)', label: 'Projects', component: 'src/pages/ProjectComponentDetail.svelte', prop: 'projects', factory: 'route', step: '/projects', port: 'navigate', route: '/projects', apiRequest: 'local only' },
					{ kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(3)', label: 'Parts', component: 'src/pages/ProjectComponentDetail.svelte', prop: 'parts', factory: 'route', step: '/projects/:id/parts', port: 'navigate', route: '/projects/:id/parts', apiRequest: 'local only' },
					{ kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(4)', label: 'Components', component: 'src/pages/ProjectComponentDetail.svelte', prop: 'components', factory: 'route', step: '/projects/:id/parts/components', port: 'navigate', route: '/projects/:id/parts/components', apiRequest: 'local only' },
					{ kind: 'route', selector: 'nav.ex-crumb a:nth-of-type(5)', label: 'Card', component: 'src/pages/ProjectComponentDetail.svelte', prop: 'card', factory: 'route', step: '/projects/:id/parts/components/:partid', port: 'navigate', route: '/projects/:id/parts/components/:partid', apiRequest: 'local only' },
					{ kind: 'field', selector: 'main', label: 'part', component: 'src/pages/ProjectComponentDetail.svelte', prop: 'part', factory: 'ReadPartDetail', step: 'read-part-detail', port: 'part', apiRequest: 'GET /api/projects/:projectId/parts/components/:partId' },
					{ kind: 'field', selector: 'main h1, h1#ny-title, h1', label: 'PageHeading', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ReadPartDetail', step: 'read-part-detail', port: 'part', apiRequest: 'GET /api/projects/:projectId/parts/components/:partId' }
				],
				design: [
					{
						viewport: 'desktop',
						css: '',
						html: '<main><nav class="ex-crumb"><a href="#">Projects</a><a href="#">Harness</a><a href="#">Parts</a><a href="#">Components</a><a href="#">Card</a></nav><h1>Card</h1></main>'
					}
				],
				states: [
					{
						name: 'populated',
						when: 'Loaded',
						shows: 'Component detail',
						fixtureProps: {
							'src/pages/ProjectComponentDetail.svelte': {
								projectId: 'project-1',
								part: { id: 'card', title: 'Card', summary: 'Card summary', projectName: 'Example Project', responsibility: 'Card', inputs: [], outputs: [], errors: [], states: [], usage: [], screenshots: { design: [], recorded: null }, factories: [], declaredTests: [], changed: false, planned: false, hasPlan: true, lifecycle: 'approved', verification: 'verified', verificationNote: '', latestVersion: null, approvedVersion: null, preview: null }
							},
							'packages/reports/src/built/components/PageHeading.svelte': { title: 'Card' }
						}
					}
				],
				issues: ['Unbound design <a> "Harness"', 'Breadcrumb binding "nav.ex-crumb a:nth-of-type(5)" uses hardcoded sample label "Card"']
			};
			writeFileSync(join(dir, 'ui-wiring.json'), JSON.stringify(plan, null, 2));
			writeFileSync(join(dir, 'plan.json'), JSON.stringify({ uiWiring: plan, sections: [] }, null, 2));
			writeFileSync(join(dir, 'run-receipt.json'), JSON.stringify({ status: 'failed', steps: [{ stepId: 'save-plan', status: 'passed' }], uiWiring: { issues: plan.issues } }, null, 2));

			const res = replayNormalizePlanRun(dir, process.cwd());
			expect(res).toEqual({ ok: true, issues: [] });

			const saved = JSON.parse(readFileSync(join(dir, 'ui-wiring.json'), 'utf8')) as NormalizablePlan;
			expect(saved.bindings.find((b) => b.selector === 'nav.ex-crumb a:nth-of-type(2)')?.label).toBe('Project');
			expect(saved.bindings.find((b) => b.selector === 'nav.ex-crumb a:nth-of-type(5)')).toBeUndefined();
			const receipt = JSON.parse(readFileSync(join(dir, 'run-receipt.json'), 'utf8')) as { status: string; uiWiring: { issues: string[] }; steps: Array<{ stepId: string; note?: string; status: string }> };
			expect(receipt.status).toBe('passed');
			expect(receipt.uiWiring.issues).toEqual([]);
			expect(receipt.steps.at(-1)).toMatchObject({
				stepId: 'normalize-stored-proposal',
				status: 'passed',
				note: 'normalised from stored proposal'
			});
		} finally {
			rmSync(dir, { recursive: true, force: true });
		}
	});

	test('drops duplicate page title binding when PageHeading.svelte already owns title', () => {
		const plan: NormalizablePlan = {
			target: 'HubPlansPage',
			kind: 'page',
			bindings: [
				{ kind: 'field', selector: 'main #ny-title', label: 'Page title', component: 'packages/reports/src/built/pages/HubPlansPage.svelte', prop: 'title', factory: 'ReadPlans', step: 'read-plans', port: 'plans', apiRequest: 'GET /api/plans' },
				{ kind: 'field', selector: 'main h1, h1#ny-title, h1', label: 'PageHeading', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' }
			],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Plans',
					fixtureProps: {
						'packages/reports/src/built/pages/HubPlansPage.svelte': { status: 'active' },
						'packages/reports/src/built/components/PageHeading.svelte': { title: 'Plans' }
					}
				}
			],
			issues: []
		};
		const { plan: next, changed } = normalizeProposalPlan(plan);
		expect(changed).toBe(true);
		expect(next.bindings.some((b) => b.component.endsWith('/HubPlansPage.svelte') && b.prop === 'title')).toBe(false);
		expect(next.bindings.some((b) => b.component.endsWith('/PageHeading.svelte') && b.prop === 'title')).toBe(true);
	});

	test('refreshes FeedbackWidget canonical states with multi-action reach, drag, and expectDisabledAfter', () => {
		const plan: NormalizablePlan = {
			target: 'FeedbackWidget',
			kind: 'component',
			bindings: [],
			states: [{ name: 'open', when: 'old', shows: 'old' }],
			issues: []
		};
		const { plan: next, changed } = normalizeProposalPlan(plan);
		expect(changed).toBe(true);
		const sending = next.states.find((s) => s.name === 'sending') as Record<string, unknown> | undefined;
		const empty = next.states.find((s) => s.name === 'empty') as Record<string, unknown> | undefined;
		const cropped = next.states.find((s) => s.name === 'cropped') as Record<string, unknown> | undefined;
		expect((sending?.reach as { actions?: unknown[]; expectDisabledAfter?: string[] })?.actions).toHaveLength(2);
		expect((sending?.reach as { expectDisabledAfter?: string[] })?.expectDisabledAfter).toEqual(['button.btn.btn-send']);
		expect((empty?.reach as { expectDisabledAfter?: string[] })?.expectDisabledAfter).toEqual(['button.btn.btn-send']);
		expect((cropped?.reach as { actions?: unknown[] })?.actions).toHaveLength(2);
	});

	test('coverage accepts PageHeading.title as covering main #ny-title inventory field', () => {
		const issues: string[] = [];
		coverage(
			[{ kind: 'field', selector: 'main #ny-title', label: 'Task title' }],
			{
				bindings: [
					{
						kind: 'field',
						selector: 'main h1, h1#ny-title, h1',
						label: 'PageHeading',
						component: 'packages/reports/src/built/components/PageHeading.svelte',
						prop: 'title',
						factory: 'ReadTaskDetail',
						step: 'read-task-detail',
						port: 'task'
					}
				],
				states: [
					{ name: 'populated', when: 'Loaded', shows: 'Task', fixtureProps: {} },
					{ name: 'loading', notApplicable: 'route' },
					{ name: 'empty', notApplicable: 'route' },
					{ name: 'error', notApplicable: 'route' },
					{ name: 'disabled', notApplicable: 'route' },
					{ name: 'offline', notApplicable: 'route' },
					{ name: 'pending approval', notApplicable: 'route' }
				]
			} as Parameters<typeof coverage>[1],
			issues
		);
		expect(issues).toEqual([]);
	});

	test('converts raw ExplorerCaptureGallery items in pending approval state of ProjectComponentDetail', () => {
		const pageComp = 'packages/reports/src/built/pages/ProjectComponentDetailPage.svelte';
		const galComp = 'packages/reports/src/components/explorer-ui/explorer-gallery/ExplorerCaptureGallery.svelte';
		const plan: NormalizablePlan = {
			target: 'ProjectComponentDetail',
			kind: 'page',
			bindings: [
				{
					kind: 'field',
					selector: 'main h1',
					label: 'Part title',
					component: pageComp,
					prop: 'part',
					factory: 'ReadPartDetail',
					step: 'read-part-detail',
					port: 'part'
				}
			],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Component detail',
					fixtureProps: {
						[pageComp]: { projectId: 'p1', partId: 'c1', part: { id: 'c1', title: 'Card' } },
						[galComp]: { items: [{ sha256: 'raw', url: '/old.png', viewport: 'desktop' }] }
					}
				},
				{
					name: 'pending approval',
					when: 'Pending',
					shows: 'Pending component',
					fixtureProps: {
						[pageComp]: { projectId: 'p1', partId: 'c1', part: { id: 'c1', title: 'Card' } },
						[galComp]: { items: [{ sha256: 'raw', url: '/old.png', viewport: 'desktop' }] }
					}
				}
			],
			issues: []
		};
		const { plan: next } = normalizeProposalPlan(plan);
		for (const stateName of ['populated', 'pending approval']) {
			const st = next.states.find((s) => s.name === stateName);
			const items = (st?.fixtureProps?.[galComp]?.items ?? []) as Record<string, unknown>[];
			expect(items.length).toBeGreaterThan(0);
			expect(items[0]).toHaveProperty('id');
			expect(items[0]).toHaveProperty('device');
			expect(items[0]).toHaveProperty('stateTitle');
			expect(items[0]).not.toHaveProperty('sha256');
		}
	});

	test('strips margin:auto, max-width, and horizontal padding ONLY from outermost page wrapper, keeping inner centering intact and reading card at 960px', () => {
		const html =
			'<main style="padding:40px 48px"><div class="page" style="max-width:880px;margin:0 auto"><section class="empty" style="margin:0 auto;max-width:420px;padding:12px 20px"><div class="icon"></div></section></div></main>';
		const css = [
			'main { padding: 40px 48px 64px; }',
			'main .page { max-width: 880px; margin: 0 auto; padding: 24px 32px; }',
			'main .empty { margin: 0 auto; max-width: 420px; padding: 16px 24px; text-align: center; }',
			'main .icon { margin-inline: auto; width: 32px; }',
			'main .dialog { max-width: 480px; margin: 24px auto; }',
			'@media (max-width: 768px) { main .page { max-width: 648px; margin: 0 auto; padding: 0 36px; } main .empty { margin: 0 auto; } }'
		].join('\n');
		const plan: NormalizablePlan = {
			target: 'HubSettingsPage',
			kind: 'page',
			design: [{ viewport: 'desktop', html, css }],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Settings', fixtureProps: {} }],
			issues: []
		};
		const { plan: next } = normalizeProposalPlan(plan);
		const vp = next.design?.[0];
		expect(vp?.css).toMatch(/main\s*\{\s*padding:40px 0 64px;/);
		expect(vp?.css).not.toMatch(/main\s+\.page\s*\{[^}]*max-width/);
		expect(vp?.css).not.toMatch(/main\s+\.page\s*\{[^}]*auto/);
		expect(vp?.css).toMatch(/main\s+\.page\s*\{[^}]*padding:24px 0;/);
		expect(vp?.css).toMatch(/main section\.card\s*\{\s*max-width:\s*960px;\s*width:\s*100%;\s*margin-left:\s*0;\s*margin-right:\s*0;/);
		expect(vp?.css).toMatch(/main\s+\.empty\s*\{\s*margin:\s*0\s+auto;\s*max-width:\s*420px;\s*padding:\s*16px\s+24px;/);
		expect(vp?.css).toMatch(/main\s+\.icon\s*\{\s*margin-inline:\s*auto/);
		expect(vp?.css).toMatch(/main\s+\.dialog\s*\{\s*max-width:\s*480px;\s*margin:\s*24px\s+auto/);
		expect(vp?.html).toContain('<main style="padding:40px 0;">');
		expect(vp?.html).not.toMatch(/class="page"[^>]*max-width/);
		expect(vp?.html).not.toMatch(/class="page"[^>]*auto/);
		expect(vp?.html).toContain('class="empty" style="margin:0 auto;max-width:420px;padding:12px 20px"');
	});

	test('strips Card-specific sentences in ProjectComponentDetail and task-specific sentences in ProjectFactoryDetail', () => {
		const pcdPlan: NormalizablePlan = {
			target: 'ProjectComponentDetail',
			kind: 'page',
			design: [
				{
					viewport: 'desktop',
					html: '<main><p>The card destination, present only when a destination is supplied.</p><p class="note">The card still renders when optional content is missing.</p></main>',
					css: ''
				}
			],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Detail', fixtureProps: {} }],
			issues: []
		};
		const { plan: pcdNext } = normalizeProposalPlan(pcdPlan);
		expect(pcdNext.design?.[0]?.html).not.toMatch(/The card destination|The card still renders/i);

		const pfdPlan: NormalizablePlan = {
			target: 'ProjectFactoryDetail',
			kind: 'page',
			design: [
				{
					viewport: 'desktop',
					html: '<main><p>Reads the tasks for a project and prepares them.</p><p class="sub">How this factory behaves when sample data is used for preview.</p><p class="body">In mock mode the same steps run on sample data, so the result can be checked without live data. Switch to live data to read the project tasks.</p></main>',
					css: ''
				}
			],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Detail', fixtureProps: {} }],
			issues: []
		};
		const { plan: pfdNext } = normalizeProposalPlan(pfdPlan);
		const pfdHtml = pfdNext.design?.[0]?.html ?? '';
		expect(pfdHtml).not.toMatch(/Reads the tasks|project tasks|when sample data is used for preview/i);
		expect(pfdHtml).toContain('How this factory behaves with sample data.');
		expect(pfdHtml).toContain('In mock mode the same steps run on sample data, so the result can be checked without live data.');
	});

	test('enforces Escape reach state on dialog/closable components and adds 44x44px phone touch targets on back/breadcrumb links', async () => {
		const { planStateReachIssues } = await import('../src/commands/development-tooling/factory-command/factoryRunUiStateReach');
		const cosComp = 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
		const rawCos: NormalizablePlan = {
			target: 'ChiefOfStaffWidget',
			kind: 'component',
			design: [{ viewport: 'desktop', html: '<main><section class="cos-widget"><textarea class="cos-composer-input"></textarea><button class="cos-close-btn">Close</button></section></main>', css: '' }],
			bindings: [
				{ kind: 'field', selector: 'textarea.cos-composer-input', label: 'Draft', component: cosComp, prop: 'draft', factory: 'ui', step: 'ui-local', port: 'draft' },
				{ kind: 'action', selector: 'button.cos-close-btn', label: 'Close', component: cosComp, prop: 'close', factory: 'ui', step: 'ui-local', port: 'close' }
			],
			states: [{ name: 'populated', when: 'Open', shows: 'Chat', fixtureProps: { [cosComp]: { draft: '' } } }],
			issues: []
		};
		expect(planStateReachIssues(rawCos).some((i) => /press: "Escape"/.test(i))).toBe(true);
		const { plan: normCos } = normalizeProposalPlan(rawCos);
		expect(normCos.design?.[0]?.html).toContain('role="dialog"');
		expect(normCos.states.some((s) => s.name === 'escapeCloses')).toBe(true);
		expect(planStateReachIssues(normCos)).toEqual([]);

		const backPlan: NormalizablePlan = {
			target: 'HubNeedsYouAnswerPage',
			kind: 'page',
			design: [{ viewport: 'phone', html: '<main><a id="pg-needs-you" href="/needs-you">← Needs you</a></main>', css: 'main { padding: 24px 16px; }' }],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Answer', fixtureProps: {} }],
			issues: []
		};
		const { plan: normBack } = normalizeProposalPlan(backPlan);
		expect(normBack.design?.[0]?.css).toContain('min-height: 44px; display: inline-flex;');
		expect(normBack.design?.[0]?.css).not.toContain('min-width: 44px');
		expect(normBack.design?.[0]?.css).toContain('padding-left: 0;');
	});

	test('covers rehearsal rules: leaked literal check, detail slotMaps (<=80ch), FeedbackWidget phone sheet & sample send, and tab/submit 44px targets', async () => {
		const { auditRenderedDomIssues } = await import('../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks');
		const { deriveComponentSlotMaps } = await import('../src/commands/development-tooling/factory-command/uiWiringSlotMap');
		const { feedbackWidgetStates } = await import('../src/commands/development-tooling/factory-command/uiWiringFeedbackStates');

		// 1. General leaked literal check: refuses leaked "true" before "Feedback", exempts "string | null" from fixture data, always refuses "[object Object]"
		const baseSnap: Parameters<typeof auditRenderedDomIssues>[0] = {
			isShell: false,
			viewport: { width: 1440, height: 900 },
			rootText: 'Feedback',
			rootRect: { top: 0, left: 0, right: 1440, bottom: 900, width: 1440, height: 900 },
			firstContentTop: 24,
			h1s: [{ text: 'Home', visible: true }],
			headings: [{ tag: 'H1', text: 'Home', visible: true }],
			cards: [],
			looseIconsOrButtons: 0,
			clippedTexts: [],
			countLabels: [],
			visibleItemCount: 1,
			sectionTexts: []
		};
		const leakIssues = auditRenderedDomIssues(
			{ ...baseSnap, rootText: 'true Feedback', leakedLiterals: [{ el: '<button.trigger>', token: 'true', text: 'true Feedback' }] },
			{ expectedSections: [], fixtureProps: { sampleMode: true } }
		);
		expect(leakIssues.some((i) => /Leaked literal "true"/.test(i))).toBe(true);

		const contractCellOk = auditRenderedDomIssues(
			{ ...baseSnap, rootText: 'string | null', leakedLiterals: [{ el: '<td>', token: 'null', text: 'string | null' }] },
			{ expectedSections: [], fixtureProps: { part: { inputs: [{ name: 'title', type: 'string | null' }] } } }
		);
		expect(contractCellOk.some((i) => /Leaked literal/.test(i))).toBe(false);

		const objAlwaysBad = auditRenderedDomIssues(
			{ ...baseSnap, rootText: '[object Object]', leakedLiterals: [{ el: '<p>', token: '[object Object]', text: '[object Object]' }] },
			{ expectedSections: [], fixtureProps: { label: '[object Object]' } }
		);
		expect(objAlwaysBad.some((i) => /Leaked literal "\[object Object\]"/.test(i))).toBe(true);

		// 2. Detail slotMaps cover Not described / Passed once / Built / object-position:top & all labels <= 80 chars
		for (const [target, comp] of [
			['ProjectFactoryDetail', 'src/pages/ProjectFactoryDetail.svelte'],
			['ProjectComponentDetail', 'src/pages/ProjectComponentDetail.svelte'],
			['ProjectPageDetail', 'src/pages/ProjectPageDetail.svelte']
		] as const) {
			const maps = deriveComponentSlotMaps(target, [], [
				{ kind: 'route', component: comp, prop: 'project', selector: 'nav.ex-crumb a:nth-of-type(2)' },
				{ kind: 'field', component: comp, prop: 'part', selector: 'main' }
			]);
			for (const s of maps[0].slots) {
				if (s.label) expect(s.label.length).toBeLessThanOrEqual(80);
			}
			const labels = maps[0].slots.map((s) => s.label ?? '').join(' | ');
			if (target === 'ProjectFactoryDetail') {
				expect(labels).toContain('Not recorded');
				expect(labels).toContain('Passed');
				expect(labels).toContain('Built');
			} else if (target === 'ProjectComponentDetail') {
				expect(labels).toContain('Not described');
			} else {
				expect(labels).toContain('object-position:top');
				expect(labels).toContain('Desktop/Tablet/Phone');
			}
		}

		// 3. FeedbackWidget phone sheet + whole screenshot + sample send (0 requests) + 44px tabs/submit
		const fbPlan: NormalizablePlan = {
			target: 'FeedbackWidget',
			kind: 'component',
			design: [{ viewport: 'phone', html: '<main><button class="trigger" aria-label="Open feedback"><span class="mark"></span><span>Feedback</span></button></main>', css: '' }],
			bindings: [],
			states: [{ name: 'open', when: 'Open', shows: 'Open', fixtureProps: {} }],
			issues: []
		};
		const { plan: normFb } = normalizeProposalPlan(fbPlan);
		expect(normFb.design?.[0]?.css).toContain('object-fit: contain; object-position: top center');
		expect(normFb.design?.[0]?.css).toContain('calc(100vw - 32px)');
		const sampleSt = feedbackWidgetStates().find((s) => s.name === 'sample');
		expect(sampleSt?.shows).toContain('Sample mode: nothing was sent');
		expect(sampleSt?.reach && 'actions' in sampleSt.reach && sampleSt.reach.actions?.some((a) => a.prop === 'submitFeedback' && a.expectedCalls === 0)).toBe(true);
		expect(sampleSt?.reach && 'expectDisabledAfter' in sampleSt.reach ? sampleSt.reach.expectDisabledAfter : undefined).toBeUndefined();

		const tabPlan: NormalizablePlan = {
			target: 'HubNeedsYouAnswerPage',
			kind: 'page',
			design: [{ viewport: 'phone', html: '<main><nav class="ex-tabs"><a href="#">Pages</a></nav><button id="pg-submit-answer">Submit</button></main>', css: '' }],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Answer', fixtureProps: {} }],
			issues: []
		};
		const { plan: normTab } = normalizeProposalPlan(tabPlan);
		expect(normTab.design?.[0]?.css).toContain('main nav.ex-tabs a');
		expect(normTab.design?.[0]?.css).toContain('main button#pg-submit-answer { min-height: 44px; }');
	});

	test('Scheduled calendar derives status strictly from dueAt vs now (no past wording after now, no Upcoming before now)', async () => {
		const {
			SCHEDULED_FIXED_CLOCK,
			SCHEDULED_WEEK_SAMPLE,
			scheduledRunStatus
		} = await import('../src/commands/development-tooling/factory-command/uiWiringScheduledStates');
		const nowMs = Date.parse(SCHEDULED_FIXED_CLOCK);
		const pastWordings = new Set(['Has not started', 'Running', 'Queued', 'No result recorded']);
		const statuses = SCHEDULED_WEEK_SAMPLE.map((run) => {
			const label = scheduledRunStatus(run, SCHEDULED_FIXED_CLOCK);
			const dueMs = Date.parse(run.dueAt);
			if (dueMs >= nowMs) {
				expect(label).toBe('Upcoming');
				expect(pastWordings.has(label)).toBe(false);
			} else {
				expect(label).not.toBe('Upcoming');
				expect(pastWordings.has(label)).toBe(true);
			}
			return label;
		});
		expect(statuses).toContain('Has not started');
		expect(statuses).toContain('Running');
		expect(statuses).toContain('No result recorded');
		expect(statuses).toContain('Upcoming');
		// Future run with dueState='due' or 'blocked' is still Upcoming, never past wording
		expect(scheduledRunStatus({ dueAt: '2026-12-14T12:30:00.000Z', dueState: 'due', source: 'tracker' }, SCHEDULED_FIXED_CLOCK)).toBe('Upcoming');
		expect(scheduledRunStatus({ dueAt: '2026-12-14T12:30:00.000Z', dueState: 'running', source: 'tracker' }, SCHEDULED_FIXED_CLOCK)).toBe('Upcoming');
		// Past queued tracker run -> Queued; past blocked -> Has not started; past claude -> No result recorded
		expect(scheduledRunStatus({ dueAt: '2026-12-14T09:00:00.000Z', dueState: 'queued', source: 'tracker' }, SCHEDULED_FIXED_CLOCK)).toBe('Queued');
		expect(scheduledRunStatus({ dueAt: '2026-12-14T09:00:00.000Z', dueState: 'blocked', source: 'tracker' }, SCHEDULED_FIXED_CLOCK)).toBe('Has not started');
		expect(scheduledRunStatus({ dueAt: '2026-12-14T09:00:00.000Z', dueState: 'scheduled', source: 'claude' }, SCHEDULED_FIXED_CLOCK)).toBe('No result recorded');

		// Europe/Lisbon timezone boundaries: winter (UTC+0), summer (UTC+1), midnight rollover, spring/autumn DST transitions
		const { formatLisbonDayAndTime, lisbonDayBounds } = await import('../src/commands/development-tooling/factory-command/uiWiringScheduledStates');
		expect(formatLisbonDayAndTime('2026-12-14T08:00:00.000Z')).toEqual({ dateYmd: '2026-12-14', hhmm: '08:00' }); // winter = UTC
		expect(formatLisbonDayAndTime('2026-07-15T08:00:00.000Z')).toEqual({ dateYmd: '2026-07-15', hhmm: '09:00' }); // summer = UTC+1
		expect(formatLisbonDayAndTime('2026-07-15T23:30:00.000Z')).toEqual({ dateYmd: '2026-07-16', hhmm: '00:30' }); // midnight rollover to next Lisbon day
		const springDst = lisbonDayBounds('2026-03-29'); // spring forward: 23h day
		expect((springDst.to - springDst.from) / 3_600_000).toBe(23);
		const autumnDst = lisbonDayBounds('2026-10-25'); // autumn fall back: 25h day
		expect((autumnDst.to - autumnDst.from) / 3_600_000).toBe(25);

		// Narrow calendar scroll-box exemption: single data-calendar-scroll="week-body" on ScheduledCalendar allowed, other list scroll-boxes stay rejected
		const { checkPageRootStaticCss } = await import('../src/commands/development-tooling/factory-command/uiWiringSourceCss');
		const okIssues: string[] = [];
		checkPageRootStaticCss('main { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; } .cal-time-scroll { max-height: 520px; overflow-y: auto; }', '<main><PageHeading /><section data-part="ScheduledCalendar"><div class="cal-time-scroll" data-calendar-scroll="week-body"></div></section></main>', okIssues);
		expect(okIssues).toEqual([]);
		const badIssues: string[] = [];
		checkPageRootStaticCss('main { padding: 0; margin: 0; display: flex; flex-direction: column; gap: 24px; } .ny-grid { max-height: 520px; overflow-y: auto; }', '<main><PageHeading /></main>', badIssues);
		expect(badIssues.some((i) => i.includes('inner scroll box'))).toBe(true);
	});

	test('normalizes TasksBoard with canonical states, distinct bindings, slotMap, and zero undeclared props', async () => {
		const { deriveComponentSlotMaps, slotMapIssues } = await import('../src/commands/development-tooling/factory-command/uiWiringSlotMap');
		const { planStateReachIssues } = await import('../src/commands/development-tooling/factory-command/factoryRunUiStateReach');
		const raw: NormalizablePlan = {
			target: 'TasksBoard',
			kind: 'component',
			design: [{ viewport: 'desktop', html: '<main><div class="tb-wrap"><div class="tb-cols"><section class="tb-col tb-col--needs"></section></div></div></main>', css: '' }],
			bindings: [],
			states: [{ name: 'populated', when: 'Loaded', shows: 'Board', fixtureProps: {} }],
			issues: []
		};
		const { plan } = normalizeProposalPlan(raw);
		const comp = 'packages/reports/src/built/components/TasksBoard.svelte';
		const declaredProps = new Set(plan.bindings.filter((b) => b.kind === 'field').map((b) => b.prop));
		const fieldSelectors = plan.bindings.filter((b) => b.kind === 'field').map((b) => b.selector);
		expect(new Set(fieldSelectors).size).toBe(fieldSelectors.length);
		for (const st of plan.states) {
			if (st.notApplicable) continue;
			const props = (st.fixtureProps?.[comp] ?? {}) as Record<string, unknown>;
			for (const key of Object.keys(props)) expect(declaredProps.has(key)).toBe(true);
		}
		const pop = plan.states.find((s) => s.name === 'populated');
		const cols = ((pop?.fixtureProps?.[comp] as Record<string, unknown>)?.columns ?? []) as Array<{ id: string; items: unknown[]; total: number }>;
		expect(cols.find((c) => c.id === 'blocked')?.items.length).toBe(6);
		expect(cols.find((c) => c.id === 'done')?.items.length).toBe(6);
		const unavail = plan.states.find((s) => s.name === 'columnsUnavailable');
		const uCols = ((unavail?.fixtureProps?.[comp] as Record<string, unknown>)?.columns ?? []) as Array<{ id: string; status: string; unavailableReason?: string }>;
		expect(uCols.find((c) => c.id === 'blocked')).toMatchObject({ status: 'unavailable', unavailableReason: 'noneLinked' });
		expect(uCols.find((c) => c.id === 'done')).toMatchObject({ status: 'unavailable', unavailableReason: 'noAnswer' });
		const partial = plan.states.find((s) => s.name === 'partialDone');
		const pCols = ((partial?.fixtureProps?.[comp] as Record<string, unknown>)?.columns ?? []) as Array<{ id: string; partial?: boolean }>;
		expect(pCols.find((c) => c.id === 'done')?.partial).toBe(true);
		const slotMaps = deriveComponentSlotMaps(plan.target, plan.design ?? [], plan.bindings);
		expect(slotMapIssues(slotMaps, plan.design ?? [], plan.states)).toEqual([]);
		expect(planStateReachIssues(plan)).toEqual([]);
	});
});

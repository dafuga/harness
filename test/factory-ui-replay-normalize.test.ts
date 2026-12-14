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
			expect(saved.bindings.find((b) => b.selector === 'nav.ex-crumb a:nth-of-type(5)')?.label).toBe('Part');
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

	test('drops duplicate page taskTitle binding when PageHeading.svelte already owns title', () => {
		const plan: NormalizablePlan = {
			target: 'HubTaskDetailPage',
			kind: 'page',
			bindings: [
				{ kind: 'field', selector: 'main #ny-title', label: 'Task title', component: 'packages/reports/src/built/pages/HubTaskDetailPage.svelte', prop: 'taskTitle', factory: 'ReadTaskDetail', step: 'read-task-detail', port: 'task', apiRequest: 'GET /api/tasks/:id' },
				{ kind: 'field', selector: 'main h1, h1#ny-title, h1', label: 'PageHeading', component: 'packages/reports/src/built/components/PageHeading.svelte', prop: 'title', factory: 'ReadTaskDetail', step: 'read-task-detail', port: 'task', apiRequest: 'GET /api/tasks/:id' }
			],
			states: [
				{
					name: 'populated',
					when: 'Loaded',
					shows: 'Task detail',
					fixtureProps: {
						'packages/reports/src/built/pages/HubTaskDetailPage.svelte': { taskTitle: 'Review layout', status: 'active' },
						'packages/reports/src/built/components/PageHeading.svelte': { title: 'Review layout' }
					}
				}
			],
			issues: []
		};
		const { plan: next, changed } = normalizeProposalPlan(plan);
		expect(changed).toBe(true);
		expect(next.bindings.some((b) => b.prop === 'taskTitle')).toBe(false);
		expect(next.bindings.some((b) => b.component.endsWith('/PageHeading.svelte') && b.prop === 'title')).toBe(true);
		expect(next.states[0].fixtureProps?.['packages/reports/src/built/pages/HubTaskDetailPage.svelte']).toEqual({ status: 'active' });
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
});

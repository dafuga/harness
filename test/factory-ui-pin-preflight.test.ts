import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';
import { buildableUiPlan } from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { validateUiBuildRequestShape } from '../src/commands/development-tooling/factory-command/factoryRunUiTargets';

const INDEX_PATH = 'output/ember/opus/pins/index.json';
const ALL_PIN_NAMES: string[] = existsSync(INDEX_PATH)
	? Object.keys(JSON.parse(readFileSync(INDEX_PATH, 'utf8')) as Record<string, unknown>)
	: [];

describe('Pin preflight: ALL pinned plans pass canonical synthesis + code-part + prop-contract + mount checks', () => {
	it.each(ALL_PIN_NAMES)('passes preflight cleanly on pin %s', async (page) => {
		const index = JSON.parse(readFileSync(INDEX_PATH, 'utf8')) as Record<
			string,
			{ pinPath: string; planCommit: string; planSha256: string; workDir: string }
		>;
		const meta = index[page];
		expect(meta).toBeDefined();
		const pin = JSON.parse(readFileSync(meta.pinPath, 'utf8')) as {
			planPath?: string;
			approvedPlan?: Record<string, unknown>;
		};
		const res = await runPinPreflight({
			root: process.cwd(),
			page,
			planCommit: meta.planCommit,
			planSha256: meta.planSha256,
			planPath: pin.planPath,
			approvedPlan: pin.approvedPlan,
			workDir: meta.workDir
		});
		expect(res.issues).toEqual([]);
		expect(res.ok).toBe(true);
	});

	it('refuses a contradictory plan before Ember when canonical code fails code-part checks', async () => {
		const badPlan = {
			uiWiring: {
				target: 'BrokenDemoPage',
				kind: 'page',
				issues: ['Unresolved binding on demo'],
				bindings: [
					{
						kind: 'field',
						selector: 'div.demo',
						label: 'demo',
						component: 'packages/reports/src/built/pages/BrokenDemoPage.svelte',
						prop: 'demo',
						factory: 'ReadDemo',
						step: 'read-demo',
						port: 'demo'
					}
				],
				states: [
					{
						name: 'populated',
						fixtureProps: {
							'packages/reports/src/built/pages/BrokenDemoPage.svelte': { demo: 'hello' }
						}
					}
				]
			}
		};
		const res = await runPinPreflight({
			root: process.cwd(),
			page: 'BrokenDemoPage',
			approvedPlan: badPlan
		});
		expect(res.ok).toBe(false);
		expect(res.issues.join(' ')).toContain('Unresolved binding on demo');
	});

	it('HubPageStateFrame 5c23ecc995 parity: preflight rejects empty approvedPlan.parts like prepareUiTargets and buildableUiPlan recovers parts from bindings', async () => {
		const comp = 'packages/reports/src/built/components/HubPageStateFrame.svelte';
		const uiWiring = {
			version: 1 as const,
			target: 'HubPageStateFrame',
			kind: 'component' as const,
			model: 'claude-opus-4-6',
			inventory: [],
			bindings: [
				{
					kind: 'field' as const,
					selector: 'main h1',
					label: 'Page title',
					component: comp,
					prop: 'title',
					factory: 'ui-local',
					step: 'title',
					port: 'title',
					apiRequest: 'local only',
					module: 'ui-local',
					moduleSha256: null,
					definitionSha256: null
				},
				{
					kind: 'field' as const,
					selector: 'section.card',
					label: 'Frame status',
					component: comp,
					prop: 'status',
					factory: 'ui-local',
					step: 'status',
					port: 'status',
					apiRequest: 'local only',
					module: 'ui-local',
					moduleSha256: null,
					definitionSha256: null
				}
			],
			components: [],
			states: [
				{
					name: 'populated',
					when: 'ready',
					shows: 'frame',
					fixtureProps: {
						[comp]: { title: 'Tasks', status: 'ready' }
					}
				}
			],
			issues: []
		};
		const brokenPinPlan = {
			schemaVersion: 1,
			name: 'HubPageStateFrame',
			kind: 'component',
			model: 'claude-opus-4-6',
			parts: [],
			sections: [],
			shared: [],
			uiWiring
		};

		// 1. Preflight MUST reject the broken 5c23ecc995 shape with the exact same INVALID_BUILD_REQUEST error as prepareUiTargets
		const brokenRes = await runPinPreflight({
			root: process.cwd(),
			page: 'HubPageStateFrame',
			planPath: 'output/build-plans/HubPageStateFrame/run-1/plan.json',
			planCommit: '5c23ecc995e4f4c67e0e3f2b5d866363266b9b9d',
			planSha256: 'ce7e9b8b4b0722011997ea2bd46d1f903633c2fe3e80115ae60948f6cf8f27c2',
			approvedPlan: brokenPinPlan
		});
		expect(brokenRes.ok).toBe(false);
		expect(brokenRes.issues).toContain('INVALID_BUILD_REQUEST: Missing UI target or plan binding');

		// 2. Root-cause fix: buildableUiPlan recovers parts/sections from bindings even when uiWiring.components is []
		const fixedPlan = buildableUiPlan(uiWiring);
		expect(fixedPlan.parts).toEqual(['HubPageStateFrame']);
		expect(fixedPlan.sections).toHaveLength(1);
		expect(fixedPlan.sections[0].id).toBe('HubPageStateFrame');
		expect(
			validateUiBuildRequestShape({
				item: 'preflight',
				buildName: 'HubPageStateFrame',
				planPath: 'output/build-plans/HubPageStateFrame/run-1/plan.json',
				planSha256: 'ce7e9b8b4b0722011997ea2bd46d1f903633c2fe3e80115ae60948f6cf8f27c2',
				planCommit: '5c23ecc995e4f4c67e0e3f2b5d866363266b9b9d',
				approvedPlan: fixedPlan,
				targets: ['component'],
				plan: {
					item: 'preflight',
					name: 'HubPageStateFrame',
					branch: 'build/preflight',
					from: '5c23ecc995e4f4c67e0e3f2b5d866363266b9b9d',
					target: 'component',
					parts: fixedPlan.parts
				}
			})
		).toEqual([]);
	});

	it('rejects a pin whose fixtureProps carry undeclared fields (e.g. Scheduled 091210 referenceDate/timeZone regression)', async () => {
		const pagePath = 'packages/reports/src/built/pages/HubScheduledPage.svelte';
		const badScheduled = {
			schemaVersion: 1,
			name: 'HubScheduledPage',
			kind: 'page',
			parts: ['HubScheduledPage'],
			sections: [{ id: 'HubScheduledPage', path: pagePath, componentName: 'HubScheduledPage', content: '' }],
			shared: [],
			uiWiring: {
				version: 1,
				target: 'HubScheduledPage',
				kind: 'page',
				bindings: [
					{
						kind: 'field',
						selector: 'section.cal-board',
						label: 'Scheduled',
						component: pagePath,
						prop: 'scheduled',
						factory: 'ReadScheduled',
						step: 'read-scheduled',
						port: 'runs',
						apiRequest: 'GET /api/scheduled'
					}
				],
				states: [
					{
						name: 'populated',
						when: 'Loaded',
						shows: 'Calendar',
						fixtureProps: {
							[pagePath]: { scheduled: [], referenceDate: '2026-12-14T12:00:00.000Z', timeZone: 'Europe/Lisbon' }
						}
					}
				],
				issues: []
			}
		};
		const res = await runPinPreflight({
			root: process.cwd(),
			page: 'Scheduled',
			approvedPlan: badScheduled
		});
		expect(res.ok).toBe(false);
		expect(res.issues.some((i) => i.includes('Undeclared field referenceDate'))).toBe(true);
		expect(res.issues.some((i) => i.includes('Undeclared field timeZone'))).toBe(true);
	});
});

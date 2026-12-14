import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';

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
});

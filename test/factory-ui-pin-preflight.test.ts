import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { runPinPreflight } from '../src/commands/development-tooling/factory-command/uiWiringPinPreflight';

describe('Pin preflight: canonical Svelte synthesis + code-part + prop-contract + mount checks', () => {
	it.each(['Vault', 'Settings', 'Home', 'ChiefOfStaffWidget', 'FeedbackWidget'])(
		'passes preflight cleanly on valid pin %s',
		async (page) => {
			const indexPath = 'output/ember/opus/pins/index.json';
			if (!existsSync(indexPath)) return;
			const index = JSON.parse(readFileSync(indexPath, 'utf8')) as Record<
				string,
				{ pinPath: string; planCommit: string; planSha256: string; workDir: string }
			>;
			const meta = index[page];
			if (!meta || !existsSync(meta.pinPath)) return;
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
		}
	);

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

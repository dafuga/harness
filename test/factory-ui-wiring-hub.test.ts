import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { readWiring } from '../src/commands/development-tooling/factory-command/uiWiringProof';
import { digest } from '../src/commands/development-tooling/factory-command/uiWiringRegistry';
import {
	readAndVerifyReferenceCrops,
	resolvePartReferenceCrops
} from '../src/commands/planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { withTempDir } from './support/temporary';

const base = 'output/build-plans/prototypes/harness-hub-final';
const controls = 'packages/reports/src/components/projects-sessions/hub-home';
const cases = [
	{
		page: 'agents',
		name: 'ItemCard',
		content: `<script>let {cards,onChat}=$props();</script>
			<div data-field="cards">{#each cards as card}{card.displayName}{/each}</div>
			<button data-action="onChat" onclick={onChat}>Open chat</button>`
	},
	{
		page: 'home-settings',
		name: 'Meter',
		content: `<script>let {value,breakdown}=$props();</script>
			<span data-field="value">{value}%</span>
			<div data-field="breakdown">{#each breakdown as row}{row.label}{/each}</div>`
	},
	{
		page: 'prototype',
		name: 'Picker',
		content: `<script>let {platforms,onSelectPlatform}=$props();</script>
			<select data-field="platforms" data-action="onSelectPlatform" onchange={onSelectPlatform}>
				{#each platforms as platform}<option value={platform.id}>{platform.name}</option>{/each}
			</select>`
	}
];

// Isolate the real code-part step so no other build stage or delivery operation runs.
function isolateCodePart(root: string) {
	const path = 'output/built-factories/UIBuildFactory/steps/code-part/code-part.ts';
	const spec = 'designs/factories/UIBuildFactory/factory.json';
	const { name, steps } = JSON.parse(readFileSync(spec, 'utf8'));
	const step = steps.find((row: { id: string }) => row.id === 'code-part');
	mkdirSync(join(root, dirname(path)), { recursive: true });
	mkdirSync(join(root, dirname(spec)), { recursive: true });
	writeFileSync(join(root, path), readFileSync(path));
	writeFileSync(join(root, spec), JSON.stringify({ name, steps: [{ ...step, after: [] }] }));
}

function checkExport(folder: string, path: string, name: string) {
	const raw = readFileSync(join(folder, 'plan.json'), 'utf8');
	const plan = JSON.parse(raw);
	const manifest = readAndVerifyReferenceCrops(folder, { requireApproved: true });
	expect(plan.referenceCropsSha256).toBe(manifest.manifestSha256);
	expect(plan.approval).toEqual(manifest.approval);
	expect(plan.prototype).toEqual(manifest.prototype);
	expect(plan.prototype.version).toBe('1797919839-2e0c');
	expect(plan.snapshotPath).toBe('prototype-snapshot.html');
	expect(digest(readFileSync(join(folder, plan.snapshotPath), 'utf8'))).toBe(plan.prototype.sha256);
	expect(plan.snapshotSha256).toBe(plan.prototype.sha256);
	const referenceCrops = resolvePartReferenceCrops(manifest, name);
	expect(referenceCrops.length).toBeGreaterThan(0);
	expect(plan.shared).toContainEqual(expect.objectContaining({ name, path, referenceCrops }));
	return { approvedPlan: plan, planSha256: digest(raw) };
}

test.each(cases)(
	'approved Hub $page wiring reaches mock code-part for $name',
	async ({ page, name, content }) => {
		const planCommit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
		const folder = join(base, page);
		const planPath = join(folder, 'plan.json');
		const path = controls + '/' + name + '.svelte';
		const request = {
			name: 'harness-hub-' + page,
			planCommit,
			planPath,
			...checkExport(folder, path, name),
			wiringPath: join(folder, 'ui-wiring.json')
		};
		const plan = readWiring(process.cwd(), request);
		expect(plan.bindings).toHaveLength(2);
		for (const row of plan.bindings) {
			expect(row.component).toBe(path);
			expect(row.moduleSha256).toBeTruthy();
			expect(row.definitionSha256).toBeTruthy();
		}
		await withTempDir('hub-wiring-', async (root) => {
			isolateCodePart(root);
			const reply = { 'ui-part-code': JSON.stringify({ files: [{ path, content }] }) };
			const run = await runFactory('UIBuildFactory', {
				root,
				uiProjectRoot: process.cwd(),
				outDir: join(root, 'out'),
				mock: true,
				env: {},
				fixture: { 'code-part': { reply } },
				inputs: {
					...request,
					'wave-work': {},
					'prepared-targets': [{ path }],
					'judge-rows': [{ target: path }]
				}
			});
			expect(run.steps).toMatchObject([{ status: 'passed' }]);
			expect(run.uiWiring?.issues).toEqual([]);
			expect(run.paidCalls).toBe(0);
		});
	}
);

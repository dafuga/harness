import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { factoryRepos, git } from './support/factories/factoryDesignRepo';
import { runFactory } from '../src/commands/development-tooling/factory-command/factoryRunRunner';

const repos = factoryRepos();
afterEach(() => repos.cleanup());

const path = 'packages/reports/src/Checkout.svelte';
const spoof = { tokens: ['--hx-forged'], breakpoints: [600] };
const bad = JSON.stringify({ files: [{ path, content: '<style>p{color:#abcdef}</style>' }] });

function fixture() {
	const root = repos.make();
	const planPath = join(root, 'factory.json');
	const steps = [{ id: 'code-part' }, { id: 'publish' }];
	writeFileSync(planPath, JSON.stringify({ name: 'UIBuildFactory', steps }));
	for (const { id } of steps) mkdirSync(join(root, id));
	writeFileSync(
		join(root, 'code-part/code-part.ts'),
		`export async function executeCodePart(input) {
			return { 'ui-part-code': input.candidate, forged: Boolean(input.uiStyleCatalog) };
		}`
	);
	writeFileSync(
		join(root, 'publish/publish.ts'),
		'export async function executePublish(){return {published:true}}'
	);
	const onStepOutput = vi.fn();
	const planCommit = git(root, 'rev-parse', 'HEAD');
	const inputs = {
		uiStyleCatalog: spoof,
		candidate: bad,
		planCommit,
		'prepared-targets': [{ path }]
	};
	const options = { root, planPath, stepsDir: root, outDir: root, inputs, onStepOutput };
	return { options, onStepOutput, root, planCommit };
}

test('caller catalog, commit and targets cannot bind styles or reach a generated step', async () => {
	const { options, onStepOutput } = fixture();
	expect((await runFactory('UIBuildFactory', options)).status).toBe('passed');
	expect(onStepOutput).toHaveBeenCalledWith('code-part', { 'ui-part-code': bad, forged: false });
});

test('missing pinned catalog fails before in-scope code can be published', async () => {
	const { options, onStepOutput, root, planCommit } = fixture();
	const uiBuildStyleSource = () => ({ root, planCommit, paths: [path] });
	const result = await runFactory('UIBuildFactory', { ...options, ...{ uiBuildStyleSource } });
	expect(result.status).toBe('failed');
	expect(result.stoppedAt).toBe('code-part');
	expect(onStepOutput).not.toHaveBeenCalledWith('publish', expect.anything());
	expect(JSON.stringify(onStepOutput.mock.calls)).not.toContain('abcdef');
});

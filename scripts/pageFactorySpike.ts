import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pageRules from '../designs/page-access.json';
import { collection } from '../packages/engine/src/collection';
import { ExpectedCliError } from '../src/core/errors';
import { engineParts } from '../src/commands/development-tooling/factory-command/UIPlanFactory/pagePlan';

const manifest = 'designs/engine-pages/plans.json';
const entry = 'packages/hub/src/components/projects-sessions/HubPlansCollection.svelte';
const inputs = [
	'packages/hub/src/components/projects-sessions/HubHome.svelte',
	'packages/hub/src/lib/projects-sessions/hubPlansCollection.ts',
	'packages/engine/src/collection.ts',
	manifest,
	'packages/engine/src/access.ts',
	'packages/engine/src/pageAccess.ts',
	'designs/page-access.json',
	'packages/hub/src/routes/api/hub-home/pageData.ts',
	'packages/hub/src/components/projects-sessions/hubHomeReading.ts',
	'packages/hub/src/components/projects-sessions/hubHomeReads.ts',
	'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
	'packages/hub/src/routes/api/hub-home/homePolicy.ts',
	'packages/hub/src/components/projects-sessions/hubHomeClient.ts'
];
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const output = '.cache/harness/rbscd6/workspace';
export function workspaceSpec() {
	const { spec } = collection(read(manifest), ['plans', 'agents', 'maps']);
	assert.equal(spec.page, 'Plans');
	return spec;
}
export async function workspacePage(stage: 'plan' | 'build', name: string) {
	const root = process.cwd();
	if (
		root !== fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, '') ||
		name !== 'PlansPage'
	)
		throw new ExpectedCliError('The engine target currently supports PlansPage in this checkout.');
	const spec = workspaceSpec();
	const parts = engineParts(root, name, entry, inputs, [
		spec.item,
		spec.feedback,
		'StatusLabel',
		'Meter',
		'AppShell'
	]);
	const plan = {
		...parts,
		workspace: spec,
		factories: [],
		source: {
			endpoint: '/api/hub-home',
			serverFactory: 'HomeServerFactory',
			scope: spec.permissions.read,
			select: spec.query.select,
			query: { page: spec.query.operation },
			read: pageRules.pages.plans.read,
			userPolicy: 'designs/page-access.json',
			writes: []
		}
	};
	const file = join(output, name + '.json');
	const build = stage === 'build';
	if (!build) {
		mkdirSync(output, { recursive: true });
		writeFileSync(file, JSON.stringify(plan, null, 2) + '\n');
		return { stage, name, file, plan };
	}
	if (!existsSync(file) || JSON.stringify(read(file)) !== JSON.stringify(plan))
		throw new ExpectedCliError(
			'Missing or stale workspace plan. Run harness plan page PlansPage --target engine.'
		);
	const missing = parts.parts.filter((part) => part.action === 'build');
	if (missing.length)
		throw new ExpectedCliError(
			'Missing page dependencies: ' + missing.map((p) => p.name).join(', ')
		);
	const log = join(output, 'hub-build.log');
	try {
		const result = execFileSync('bun', ['run', '--cwd', 'packages/hub', 'build'], {
			encoding: 'utf8',
			maxBuffer: 16 * 1024 * 1024,
			stdio: 'pipe'
		});
		writeFileSync(log, result);
	} catch (error) {
		const failure = error as { stdout?: string; stderr?: string };
		writeFileSync(log, (failure.stdout ?? '') + (failure.stderr ?? ''));
		throw new ExpectedCliError('Hub build failed. See ' + log);
	}
	const receipt = {
		stage,
		name,
		entry,
		file,
		query: spec.query.operation,
		fields: spec.query.select,
		factories: plan.factories,
		log,
		output: 'packages/hub/.svelte-kit/cloudflare'
	};
	assert(existsSync(receipt.output + '/_worker.js'), 'Missing Hub worker');
	writeFileSync(join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
	return receipt;
}

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
	existsSync,
	readFileSync,
	writeFileSync,
	mkdirSync,
	mkdtempSync,
	cpSync,
	constants,
	copyFileSync,
	rmSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectionSchema } from '../packages/engine/src/collection';
import {
	runFactoryBuild,
	createFakeIssueOpener
} from '../src/commands/development-tooling/factory-command/factoryBuildRunner';
import { ExpectedCliError } from '../src/core/errors';
import { engineParts } from '../src/commands/development-tooling/factory-command/UIPlanFactory/pagePlan';
import { contracts } from '../packages/engine/src/testing';

const manifest = 'designs/engine-pages/plans.json';
const entry = 'packages/hub/src/components/projects-sessions/HubPlansCollection.svelte';
const inputs = [
	'packages/hub/src/components/projects-sessions/HubHome.svelte',
	'packages/hub/src/lib/projects-sessions/hubPlansCollection.ts',
	'packages/engine/src/collection.ts',
	manifest,
	'designs/factories/PlansFactory/factory.json',
	'scripts/factoryContractsSpike.json'
];
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const output = '.cache/harness/rbscd6/workspace';
export function workspaceSpec() {
	const spec = collectionSchema.parse(read(manifest));
	assert.equal(spec.factory, 'PlansFactory');
	assert.equal(spec.page, 'Plans');
	const definition = read(inputs[4]!);
	assert.equal(definition.name, spec.factory);
	assert.deepEqual(
		definition.steps.map((s: { id: string }) => s.id),
		spec.steps,
		'Factory steps differ from the page contract'
	);
	return spec;
}

// A missing implementation may only be filled by the normal approval-gated factory builder.
// Stage its output, never replace an existing module and never publish a branch from a page build.
export async function supplyFactory(
	spec: ReturnType<typeof workspaceSpec>,
	root: string,
	build = runFactoryBuild
) {
	const folder = join(root, 'output/built-factories', spec.factory);
	const path = (id: string) => join('steps', id, id + '.ts');
	const missing = spec.steps.filter((id) => !existsSync(join(folder, path(id))));
	if (!missing.length) return { name: spec.factory, reused: spec.steps, built: [] };
	const cache = join(root, output);
	mkdirSync(cache, { recursive: true });
	const staging = mkdtempSync(join(cache, 'factory-'));
	try {
		if (existsSync(folder)) cpSync(folder, staging, { recursive: true });
		const receipt = await build(spec.factory, {
			root,
			outDir: staging,
			parts: spec.steps.length,
			resume: true,
			model: 'muse-ember-1.1',
			maxModel: 'muse-ember-1.1',
			issueOpener: createFakeIssueOpener()
		});
		if (receipt.status !== 'complete' || receipt.mode !== 'LIVE')
			throw new ExpectedCliError('Factory build did not pass its live checks.');
		for (const id of spec.steps) {
			const bytes = readFileSync(join(staging, path(id)));
			assert(bytes.length, 'No implementation for ' + id);
			if (!missing.includes(id))
				assert(
					bytes.equals(readFileSync(join(folder, path(id)))),
					'Builder changed an existing implementation. Review ' + id
				);
		}
		for (const id of missing) {
			const target = join(folder, path(id));
			mkdirSync(dirname(target), { recursive: true });
			copyFileSync(join(staging, path(id)), target, constants.COPYFILE_EXCL);
		}
		return {
			name: spec.factory,
			reused: spec.steps.filter((id) => !missing.includes(id)),
			built: missing
		};
	} finally {
		rmSync(staging, { recursive: true, force: true });
	}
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
	const factoryTests = contracts
		.parse(read('scripts/factoryContractsSpike.json'))
		.filter((s) => s.name === spec.factory);
	assert(factoryTests.length);
	const plan = {
		...parts,
		workspace: spec,
		factoryTests,
		source: {
			endpoint: '/api/hub-home',
			serverFactory: 'HomeServerFactory',
			scope: 'owner',
			read: ['snapshot.plans', 'snapshot.agents', 'liveOverview'],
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
	const factory = await supplyFactory(spec, root);
	const { checkPageFactories } = await import('./factoryContractsSpike');
	const checked = await checkPageFactories({ factoryTests });
	if (!checked.passed) throw new ExpectedCliError('PlansFactory contract checks failed.');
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
		factory,
		checked,
		log,
		output: 'packages/hub/.svelte-kit/cloudflare'
	};
	assert(existsSync(receipt.output + '/_worker.js'), 'Missing Hub worker');
	writeFileSync(join(output, 'receipt.json'), JSON.stringify(receipt, null, 2) + '\n');
	return receipt;
}

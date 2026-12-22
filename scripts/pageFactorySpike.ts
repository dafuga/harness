import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import registry from '../designs/page-operations.json';
import { pageAccess, pageOperations } from '../packages/engine/src/pageAccess';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pageRules from '../designs/page-access.json';
import { collection } from '../packages/engine/src/collection';
import { ExpectedCliError } from '../src/core/errors';
import { engineParts } from '../src/commands/development-tooling/factory-command/UIPlanFactory/pagePlan';

const manifest = 'designs/engine-pages/plans.json';

const inputs = [
	'packages/hub/src/routes/+layout.server.ts',
	'packages/hub/src/routes/+layout.ts',
	'packages/hub/src/routes/+layout.svelte',
	'packages/hub/src/components/projects-sessions/HubHome.svelte',
	'designs/page-operations.json',
	'packages/hub/src/lib/factories/HomeServerFactory.ts',
	'packages/hub/src/components/projects-sessions/HubRootPage.svelte',
	'packages/hub/src/routes/api/hub-home/+server.ts',
	'packages/reports/src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte',
	'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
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

function describe(name: string) {
	const id = (Object.keys(registry.pages) as (keyof typeof registry.pages)[]).find(
		(k) => registry.pages[k].name === name
	);
	if (!id) throw new ExpectedCliError('Choose a registered Hub page or HubPages.');
	const { entry, scope } = registry.pages[id];
	const policy = pageRules.pages[id];
	const file = 'designs/engine-pages/' + id + '.json';
	const spec = id === 'plans' ? workspaceSpec() : null;
	const deps = [...inputs, file];
	if (spec)
		deps.push(
			'packages/hub/src/lib/projects-sessions/hubPlansCollection.ts',
			'packages/engine/src/collection.ts'
		);
	if (scope === 'project' || id === 'projects')
		deps.push(
			'packages/reports/src/components/projects-sessions/hub-home/ProjectsPage.svelte',
			'packages/reports/src/lib/projects-sessions/hub-home/nativeProjectPreview.ts',
			'packages/reports/src/components/projects-sessions/hub-home/AppPageModal.svelte',
			'packages/reports/src/components/projects-sessions/hub-home/SpotPicker.svelte',
			'packages/reports/src/components/projects-sessions/hub-home/PlatformsPage.svelte'
		);
	if (id === 'signin') deps.push('packages/hub/src/utils/accounts-access/browserAuth.ts');
	const parts = engineParts(
		process.cwd(),
		name,
		entry,
		deps,
		spec ? [spec.item, spec.feedback, 'StatusLabel', 'Meter', 'AppShell'] : [],
		registry.compositions
	);
	const actions = [...policy.queries, ...policy.write].map((key) => ({
		key,
		...registry.operations[key as keyof typeof registry.operations]
	}));
	return {
		...parts,
		workspace: spec ?? { page: name, scope, design: file, entry },
		factories: [],
		source: {
			endpoint: '/api/hub-home',
			serverFactory: 'HomeServerFactory',
			scope: spec?.permissions.read ?? scope,
			select: spec?.query.select ?? policy.read,
			query: { page: id },
			read: policy.read,
			queries: policy.queries,
			writes: policy.write,
			actions,
			userPolicy: 'designs/page-access.json'
		}
	};
}

async function batch(names: string[]) {
	const pending = names.slice(),
		results = new Map<string, ReturnType<typeof describe>>();
	async function worker() {
		for (let name = pending.shift(); name; name = pending.shift()) {
			const { stdout } = await promisify(execFile)(
				'bun',
				[fileURLToPath(import.meta.url), 'describe', name],
				{ maxBuffer: 1024 * 1024 }
			);
			results.set(name, JSON.parse(stdout));
		}
	}
	await Promise.all(Array.from({ length: Math.min(3, names.length) }, worker));
	return names.map((name) => results.get(name)!);
}
if (import.meta.main && process.argv[2] === 'describe')
	console.log(JSON.stringify(describe(process.argv[3]!)));

export async function workspacePage(stage: 'plan' | 'build', name: string) {
	if (process.cwd() !== fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, ''))
		throw new ExpectedCliError('Run the engine target from the Harness checkout.');
	pageOperations(registry.operations);
	pageAccess(pageRules, registry.sources, registry.operations);
	const all = name === 'HubPages';
	const plans = all
		? await batch(Object.values(registry.pages).map((page) => page.name))
		: [describe(name)];
	const rows = plans.map((plan) => {
		const file = join(output, plan.page + '.json');
		if (stage === 'build') {
			if (!existsSync(file) || JSON.stringify(read(file)) !== JSON.stringify(plan))
				throw new ExpectedCliError(
					'Missing or stale workspace plan. Run harness plan page ' +
						plan.page +
						' --target engine.'
				);
			const missing = plan.parts.filter((part) => part.action === 'build');
			if (missing.length)
				throw new ExpectedCliError(
					'Missing page dependencies: ' + missing.map((p) => p.name).join(', ')
				);
		}
		return { stage, name: plan.page, file, plan };
	});
	if (stage === 'plan') {
		mkdirSync(output, { recursive: true });
		for (const row of rows) writeFileSync(row.file, JSON.stringify(row.plan, null, 2) + '\n');
		return all ? { stage, name, pages: rows } : rows[0];
	}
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

	const pages = rows.map(({ name, file, plan }) => ({
		name,
		file,
		entry: plan.parts[0]!.file,
		query: plan.source.query.page,
		fields: plan.source.select,
		factories: plan.factories
	}));
	const receipt = {
		stage,
		...(all ? { name, pages } : pages[0]),
		log,
		output: 'packages/hub/.svelte-kit/cloudflare'
	};
	assert(existsSync(receipt.output + '/_worker.js'), 'Missing Hub worker');
	writeFileSync(
		join(output, all ? 'batch-receipt.json' : 'receipt.json'),
		JSON.stringify(receipt, null, 2) + '\n'
	);
	return receipt;
}

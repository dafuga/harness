// @harness-uid u_qitscem2a7
import { screenSizes } from './shared-checks/TestFactory/pictureSets';
import { projectViews, generateViews, readViews, viewPaths } from './UIBuildFactory.views';
import { HUB_API_FACTORY_BINDINGS } from '../packages/hub/src/lib/factories/HubApiGatewayFactory.bindings';
import { factoryRoute } from '../packages/engine/src/lib/development-tooling/routeParameters';
import { createHash } from 'node:crypto';
import { registeredRecordFactories } from '../packages/hub/src/routes/api/hub-home/SyncServerFactory.recordFactories';
import { randomUUID } from 'node:crypto';
import { readdirSync, realpathSync, renameSync, rmSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import {
	databasePlan,
	databaseSchema,
	type DatabasePlan
} from '../packages/engine/src/lib/development-tooling/recordEvents';
import assert from 'node:assert/strict';
import { promisify } from 'node:util';
import registry from '../designs/page-operations.json';
import {
	pageAccess,
	pageOperations
} from '../packages/engine/src/lib/development-tooling/pageAccess';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pageRules from '../designs/page-access.json';
import { collection } from '../packages/engine/src/lib/development-tooling/collection';
import { ExpectedCliError } from '../src/core/errors';
import { engineParts } from '../src/commands/development-tooling/factory-command/UIPlanFactory/pageParts';

const manifest = 'designs/engine-pages/plans.json';

const engine = (name: string) => 'packages/engine/src/lib/development-tooling/' + name + '.ts';
const inputs = [
	...viewPaths('.'),
	'designs/page-modules.json',
	'packages/hub/src/components/projects-sessions/HubPageView.svelte',
	...['workspaceViews', 'checkWorkspaceView', 'pageRunner', 'pageValues'].map(engine),
	'scripts/UIBuildFactory.views.ts',
	'packages/hub/vite.config.ts',
	'packages/hub/src/components/projects-sessions/HubRootPage.views.ts',
	'packages/engine/src/lib/development-tooling/pageViews.ts',
	'packages/engine/src/lib/development-tooling/pageActions.ts',
	'packages/engine/src/lib/development-tooling/compose.ts',
	'designs/database.json',
	'packages/hub/src/lib/factories/HubApiGatewayFactory.bindings.ts',
	'packages/hub/src/routes/api/hub-home/SyncServerFactory.recordFactories.ts',
	'packages/hub/src/lib/projects-sessions/SyncServerFactory.recordDelivery.ts',
	'packages/hub/src/routes/api/sync/syncAccount.ts',
	...[
		'recordEvents',
		'recordSchema',
		'recordDrivers',
		'recordDispatcher',
		'accountRecords',
		'access',
		'pageAccess',
		'compiler',
		'routeParameters'
	].map((name) => 'packages/engine/src/lib/development-tooling/' + name + '.ts'),
	'packages/hub/src/routes/+layout.server.ts',
	'packages/hub/src/routes/HomeServerFactory.layout.ts',
	'packages/hub/src/routes/+layout.ts',
	'packages/hub/src/routes/+layout.svelte',
	'packages/hub/src/components/projects-sessions/HubHome.svelte',
	'designs/page-operations.json',
	'packages/hub/src/lib/factories/HomeServerFactory.ts',
	'packages/hub/src/components/projects-sessions/HubRootPage.svelte',
	'packages/hub/src/routes/api/hub-home/+server.ts',
	'packages/reports/src/components/projects-sessions/hub-home/HubPersonalWorkspace.svelte',
	'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
	'designs/page-access.json',
	'packages/hub/src/routes/api/hub-home/HomeServerFactory.pageData.ts',
	'packages/hub/src/components/projects-sessions/hubHomeReading.ts',
	'packages/hub/src/components/projects-sessions/hubHomeReads.ts',
	'packages/hub/src/components/projects-sessions/HomeFactory.readChannel.ts',
	'packages/hub/src/components/projects-sessions/HubHome.projectReads.svelte.ts',
	'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
	'packages/hub/src/routes/api/hub-home/homePolicy.ts',
	'packages/hub/src/routes/api/hub-home/HomeServerFactory.requests.ts',
	'packages/hub/src/components/projects-sessions/hubHomeClient.ts'
];
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const output = '.cache/harness/rbscd6/workspace';
export function workspaceSpec() {
	const { spec } = collection(read(manifest), ['plans', 'agents', 'maps']);
	assert.equal(spec.page, 'Plans');
	return spec;
}

type GeneratedPlan = ReturnType<typeof generateViews>[number]['plan'];
function selectedFields(plan: GeneratedPlan) {
	const queries = Object.values(plan.queries).flatMap((query) =>
		Object.values<string | { from: string; rows?: Record<string, string> }>(query.select).flatMap(
			(field) => {
				if (typeof field === 'string') return [field];
				if (!field.rows) return [field.from];
				return Object.values(field.rows).map((name) => field.from + '.' + name);
			}
		)
	);
	if (!('records' in plan)) return queries;
	return [...queries, ...Object.values(plan.records).flatMap((r) => Object.values(r.fields))];
}

function describe(name: string) {
	const root = process.cwd();
	const views = projectViews(root);
	const legacy = Object.entries(registry.pages).find(([, p]) => p.name === name);
	const generated = generateViews(root).find((row) => row.plan.name === name);
	const id = legacy?.[0] ?? generated?.id;
	if (!id) throw new ExpectedCliError('Choose a registered Hub page or HubPages.');
	const viewFile = 'designs/page-views/' + id + '.json';
	const { entry, scope } = legacy?.[1] ?? { entry: viewFile, scope: 'workspace' };
	const policy = pageRules.pages[id as keyof typeof pageRules.pages];
	const file = legacy ? 'designs/engine-pages/' + id + '.json' : viewFile;
	const spec = id === 'plans' ? workspaceSpec() : null;
	const deps = [...inputs, file];
	if (generated) {
		deps.push(...generated.components.map((p) => p.file));
		if (existsSync('designs/components.json')) deps.push('designs/components.json');
	}
	if (spec)
		deps.push(
			'packages/hub/src/components/projects-sessions/HubPlansCollection.model.ts',
			'packages/engine/src/lib/development-tooling/collection.ts'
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
	const actions = [...policy.queries, ...policy.write].map((key) => {
		const operation = registry.operations[key as keyof typeof registry.operations];
		return { key, ...operation, ...factoryRoute(HUB_API_FACTORY_BINDINGS, operation) };
	});
	const endpoint = '/api/hub-home';
	const serverFactory = factoryRoute(HUB_API_FACTORY_BINDINGS, {
		path: endpoint,
		method: 'GET'
	}).factory;
	const resources = policy.read.flatMap((field) =>
		field === 'projectList' || field === 'projectSnapshot'
			? [
					{
						field,
						factory: field === 'projectList' ? 'ProjectsServerFactory' : 'PartsServerFactory'
					}
				]
			: []
	);
	const records: string[] = (policy as { records?: string[] }).records ?? [];
	const triggers = databasePlan(read('designs/database.json')).triggers.filter((t) =>
		records.includes('write.' + t.collection + '.' + t.field)
	);
	const factories = [
		...new Set([serverFactory, ...[...actions, ...resources, ...triggers].map((x) => x.factory)])
	];
	for (const route of new Set(actions.map((action) => action.route))) {
		deps.push('packages/hub/src/routes' + route + '/+server.ts');
	}
	const parts = engineParts(
		process.cwd(),
		name,
		entry,
		deps,
		spec ? [spec.item, spec.feedback, 'StatusLabel'] : [],
		generated?.components.map((part) => part.file)
	);
	return {
		...parts,
		...(generated && { view: generated.plan, components: generated.components }),
		...(Object.hasOwn(views.bindings, id) && { bindings: views.bindings[id] }),
		workspace: spec ?? { page: name, scope, design: file, entry },
		factories,
		source: {
			endpoint,
			serverFactory,
			resources,
			triggers,
			scope: spec?.permissions.read ?? scope,
			select: generated ? selectedFields(generated.plan) : (spec?.query.select ?? policy.read),
			query: { page: id },
			read: policy.read,
			queries: policy.queries,
			writes: policy.write,
			records,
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

// SvelteKit reads the Git revision separately for its server and browser bundles.
function hubRevision() {
	return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

function verifyBundle(entry: string, bundle: string, ...args: string[]) {
	execFileSync(
		'node_modules/.bin/esbuild',
		[
			entry,
			'--bundle',
			'--format=esm',
			'--platform=node',
			'--external:bun',
			'--external:bun:sqlite',
			'--external:./DesignFactory.database',
			'--external:vite',
			'--external:@sveltejs/vite-plugin-svelte',
			'--external:miniflare',
			'--external:playwright',
			'--external:jose',
			'--external:cloudflare:*',
			'--alias:$reports=./packages/reports/src',
			'--alias:$desktop=./packages/desktop/src',
			'--outfile=' + bundle
		],
		{ stdio: 'inherit' }
	);
	execFileSync('node', [bundle, ...args], { stdio: 'inherit' });
}

// The browser catalog and server-rendered views use different fixtures. Keep the
// catalog's original receipt and verify the combined set from this test run.
function collectPictures(
	directory: string,
	revision: string,
	pages: string[],
	generated: string[]
) {
	const catalog = read(join(directory, 'manifest.json'));
	if (catalog.revision !== revision) throw new ExpectedCliError('Different picture revision.');
	const images = pages.flatMap((page) =>
		Object.entries(screenSizes).map(([viewport, size]) => {
			const file = page + '-' + viewport + '.png';
			const fromView = generated.includes(page);
			if (fromView) renameSync(join(directory + '-views', file), join(directory, file));
			const png = readFileSync(join(directory, file));
			if (
				png.readUInt32BE(0) !== 0x89504e47 ||
				png.readUInt32BE(16) !== size.width ||
				png.readUInt32BE(20) !== size.height
			)
				throw new ExpectedCliError('Invalid Hub picture ' + file);
			const sha256 = createHash('sha256').update(png).digest('hex');
			if (
				!fromView &&
				!catalog.images.some(
					(entry: { file: string; sha256: string }) =>
						entry.file === file && entry.sha256 === sha256
				)
			)
				throw new ExpectedCliError('Missing catalog picture ' + file);
			return {
				page,
				viewport,
				file,
				...size,
				sha256,
				bytes: png.length,
				fixture: fromView ? 'server' : 'catalog'
			};
		})
	);
	if (
		catalog.images.length !== (pages.length - generated.length) * Object.keys(screenSizes).length ||
		new Set(images.map((i) => i.sha256)).size !== images.length
	)
		throw new ExpectedCliError('Incomplete or duplicate Hub picture set.');
	writeFileSync(
		join(directory, 'verified-pages.json'),
		JSON.stringify({ revision, tree: catalog.tree, images }, null, 2) + '\n',
		{ flag: 'wx' }
	);
	console.log('Verified', images.length, 'pictures across', pages.length, 'pages');
}

// Use the same registry as test units, but never expand a Hub run to unrelated test files.
async function hubContracts(output: string, revision: string) {
	const { hubUnits } = await import('./shared-checks/checkHubUnits');
	const { checkGit } = await import('./shared-checks/checkGit');
	const { unitJobs } = await import('./shared-checks/checkUnitJobs');
	const { runSelection } = await import('./shared-checks/checkUnitRun');
	const root = process.cwd();
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const factories = hubUnits(root, paths)
		.filter((part) => part.kind === 'factory' && part.pages.length)
		.map((part) => part.id);
	const jobs = unitJobs(root);
	const modules = jobs
		.filter(
			(job) =>
				job.module &&
				job.files.some(
					(path) => path.startsWith('packages/hub/') || path.startsWith('packages/engine/')
				)
		)
		.map((job) => job.id);
	const units = [...modules, ...factories];
	if (!modules.length || !factories.length || new Set(units).size !== units.length)
		throw new ExpectedCliError('Missing or duplicate Hub module or factory contracts.');
	const result = await runSelection(root, { units });
	writeFileSync(
		join(output, 'hub-contracts.json'),
		JSON.stringify({ modules, factories, result }, null, 2)
	);
	if (!result.passed || result.head !== revision || result.total !== units.length) {
		const failed = result.rows.filter((row) => row.error).map((row) => row.id);
		throw new ExpectedCliError('Hub contracts failed or incomplete: ' + failed.join(', '));
	}
	console.log(
		'Hub module contracts',
		modules.length,
		'page factories',
		factories.length,
		'cached',
		result.cached
	);
}

export async function testPage(
	page: string | undefined,
	options: { database?: string; target?: string }
) {
	if (options.target && options.target !== 'engine')
		throw new ExpectedCliError('Unknown test target.');
	if (options.target === 'engine' || page === 'HubPages' || (!page && !options.database)) {
		if (options.database)
			throw new ExpectedCliError('The Hub engine uses an isolated D1 database.');
		await workspacePage('test', page ?? 'HubPages');
		return;
	}
	const { testBuiltPages } = await import('./UIBuildFactory.workflow');
	await testBuiltPages(page, options.database);
}

export async function workspacePage(stage: 'plan' | 'build' | 'test', name: string) {
	if (process.cwd() !== fileURLToPath(new URL('../', import.meta.url)).replace(/\/$/, ''))
		throw new ExpectedCliError('Run the engine target from the Harness checkout.');
	const revision = stage === 'plan' ? undefined : hubRevision();
	pageOperations(registry.operations);
	const db = databasePlan(read('designs/database.json'));
	pageAccess(pageRules, registry.sources, registry.operations, db.fields);
	const registered = new Set<string>(registeredRecordFactories);
	const missingFactories = db.triggers
		.filter((t) => !registered.has(t.factory))
		.map((t) => t.factory);
	if (stage === 'build' && missingFactories.length)
		throw new ExpectedCliError(
			'Missing registered database factories: ' + [...new Set(missingFactories)].join(', ')
		);
	const all = name === 'HubPages';
	const views = projectViews(process.cwd());
	const plans = all
		? await batch(
				[...Object.values(registry.pages), ...Object.values(views.pages)].map((page) => page.name)
			)
		: [describe(name)];
	const rows = plans.map((plan) => {
		const file = join(output, plan.page + '.json');
		if (stage !== 'plan') {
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
		return all
			? {
					stage,
					name,
					pages: rows,
					database: { fields: db.fields, triggers: db.triggers, missingFactories }
				}
			: rows[0];
	}
	const receiptPath = join(output, all ? 'batch-receipt.json' : 'receipt.json');
	const worker = 'packages/hub/.svelte-kit/cloudflare/_worker.js';
	const digest = () => {
		const hash = createHash('sha256');
		for (const folder of ['cloudflare', 'output/server', 'output/client', 'cloudflare-tmp']) {
			const base = 'packages/hub/.svelte-kit/' + folder;
			const files = readdirSync(base, { recursive: true, withFileTypes: true })
				.filter((entry) => entry.isFile())
				.map((entry) => join(entry.parentPath, entry.name))
				.sort();
			for (const file of files)
				hash.update(file + '\0').update(createHash('sha256').update(readFileSync(file)).digest());
		}
		return hash.digest('hex');
	};
	if (stage === 'test') {
		const saved = existsSync(receiptPath) ? read(receiptPath) : null;
		if (
			!revision ||
			!saved ||
			saved.name !== name ||
			saved.revision !== revision ||
			!existsSync(worker) ||
			saved.workerHash !== digest()
		)
			throw new ExpectedCliError(
				'Missing or stale Hub build. Run harness build page ' + name + ' --target engine.'
			);
		const bundle = join(output, 'verify-' + randomUUID() + '.mjs');
		try {
			const directory = resolve(output, 'pictures', revision + '-' + randomUUID());
			verifyBundle(
				'scripts/verifyHubSsr.mjs',
				bundle,
				directory + '-views',
				JSON.stringify(screenSizes),
				JSON.stringify(Object.keys(views.pages))
			);
			if (all) {
				for (const check of [
					'packages/engine/test/consumer.ts',
					'packages/engine/test/testing.ts',
					'scripts/TestFactory.pageAccessTest.ts'
				])
					execFileSync('bun', [check], { stdio: 'inherit' });
				verifyBundle('scripts/TestFactory.recordEventsTest.ts', bundle, 'd1');
				execFileSync(
					'bun',
					[
						'x',
						'--no-install',
						'playwright',
						'test',
						'hub-catalog.spec.ts',
						'--workers=1',
						'--reporter=line'
					],
					{
						cwd: resolve('packages/hub'),
						stdio: 'inherit',
						env: { ...process.env, HARNESS_VERIFY: '1', HUB_CATALOG_CAPTURE_DIR: directory }
					}
				);
				collectPictures(
					directory,
					revision,
					plans.map((p) => p.source.query.page),
					Object.keys(views.pages)
				);
				console.log('Hub state pictures:', directory);
				await hubContracts(output, saved.revision);
			}
			if (revision !== hubRevision() || saved.workerHash !== digest())
				throw new ExpectedCliError('Hub build changed during tests.');
			return { stage, name, revision };
		} finally {
			rmSync(bundle, { force: true });
		}
	}
	writeFileSync(join(output, 'database-d1.sql'), databaseSchema(db, 'd1').join(';\n') + ';\n');
	const log = join(output, 'hub-build.log');
	rmSync(receiptPath, { force: true });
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

	if (revision !== hubRevision())
		throw new ExpectedCliError(
			'Hub revision changed during compilation. Discard the output and build again from one commit.'
		);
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
		workerHash: digest(),
		revision,
		...(all ? { name, pages } : pages[0]),
		log,
		output: 'packages/hub/.svelte-kit/cloudflare'
	};
	assert(existsSync(receipt.output + '/_worker.js'), 'Missing Hub worker');
	writeFileSync(receiptPath, JSON.stringify(receipt, null, 2) + '\n');
	return receipt;
}
type Options = {
	read?: string;
	queries?: string;
	records?: string;
	write?: string;
	entry?: string;
	scope?: string;
	user?: string;
	bind?: string;
	route?: string;
	method?: string;
	params?: string;
	apply?: boolean;
	on?: string;
	factory?: string;
	remove?: boolean;
	roles?: string;
	account?: string;
};
function check(ok: unknown, message: string): asserts ok {
	if (!ok) throw new ExpectedCliError(message);
}
function csv(text: string) {
	const values = text === 'none' ? [] : text.split(',').map((s) => s.trim());
	check(
		values.every(Boolean) && values.length === new Set(values).size,
		'Expected unique names or none'
	);
	return values;
}
const safe = (key: string) =>
	/^[a-zA-Z][a-zA-Z0-9_]*$/.test(key) &&
	!Object.hasOwn(Object.prototype, key) &&
	key !== 'prototype';
function local(root: string, file: string) {
	root = realpathSync(root);
	const path = resolve(root, file);
	check(
		path.startsWith(resolve(root) + '/') && existsSync(path) && realpathSync(path) === path,
		'Expected a local file for ' + file
	);
	return path;
}
function configFile(root: string, name: string) {
	const path = local(root, 'designs/' + name + '.json');
	const text = readFileSync(path, 'utf8');
	return { path, text, data: JSON.parse(text) };
}
function save(files: ReturnType<typeof configFile>[], apply?: boolean) {
	const changed = files.filter(
		(f) => JSON.stringify(f.data) !== JSON.stringify(JSON.parse(f.text))
	);
	if (apply) {
		const pending = changed.map((f) => ({ ...f, temp: f.path + '.' + randomUUID() + '.tmp' }));
		const done: typeof pending = [];
		try {
			for (const file of pending)
				writeFileSync(file.temp, JSON.stringify(file.data, null, 2) + '\n', { flag: 'wx' });
			for (const file of pending) {
				check(readFileSync(file.path, 'utf8') === file.text, 'Configuration changed during review');
				renameSync(file.temp, file.path);
				done.push(file);
			}
		} catch (error) {
			for (const file of done) writeFileSync(file.path, file.text);
			throw error;
		} finally {
			for (const file of pending) rmSync(file.temp, { force: true });
		}
	}
	return {
		applied: Boolean(apply && changed.length),
		changes: changed.map((f) => basename(f.path))
	};
}
export function configureDatabase(root: string, field: string | undefined, opts: Options) {
	const file = configFile(root, 'database');
	const data = file.data;
	if (opts.account !== undefined || opts.roles !== undefined) {
		check(
			!field &&
				opts.account &&
				opts.roles &&
				!opts.on &&
				!opts.factory &&
				!opts.read &&
				!opts.write &&
				!opts.remove,
			'Specify only --account and --roles'
		);
		check(
			!Object.hasOwn(Object.prototype, opts.account) && opts.account !== 'prototype',
			'Invalid account'
		);
		(data.roles ??= {})[opts.account] = csv(opts.roles);
		const checked = databasePlan(data);
		return {
			...save([file], opts.apply),
			account: opts.account,
			roles: checked.roles[opts.account]
		};
	}
	if (!field) {
		check(
			!opts.on && !opts.factory && !opts.read && !opts.write && !opts.remove,
			'Choose collection.field first'
		);
		return databasePlan(data);
	}
	const [collection, ...path] = field.split('.');
	const key = path.join('.');
	const match = (item: { collection: string; field: string }) =>
		item.collection === collection && item.field === key;
	const current = data.fields.find(match);
	if (!current) check(opts.read && opts.write, 'New fields require read and write permissions');
	const next = {
		collection,
		field: key,
		read: opts.read ?? current?.read,
		write: opts.write ?? current?.write
	};
	if (current) Object.assign(current, next);
	else data.fields.push(next);
	if (opts.factory || opts.on || opts.remove) {
		check(opts.factory && opts.on && safe(opts.factory), 'Supply both --on and --factory');
		const events = csv(opts.on);
		check(
			events.length && events.every((e) => ['added', 'changed', 'deleted'].includes(e)),
			'Unknown database event'
		);
		for (const event of events) {
			const binding = { collection, field: key, event, factory: opts.factory };
			const exists = data.triggers.findIndex(
				(t: DatabasePlan['triggers'][number]) =>
					match(t) && t.event === event && t.factory === opts.factory
			);
			if (opts.remove) {
				check(exists >= 0, 'Unknown binding');
				data.triggers.splice(exists, 1);
			} else if (exists < 0) data.triggers.push(binding);
		}
	}
	const plan = databasePlan(data);
	return { ...save([file], opts.apply), field: next, triggers: plan.triggers.filter(match) };
}
export function configurePage(root: string, name: string, opts: Options) {
	const routes = configFile(root, 'page-operations');
	const policy = configFile(root, 'page-access');
	const { pages, operations, sources } = routes.data;
	const extra = existsSync(join(root, 'designs/page-views')) ? readViews(root).pages : {};
	let id = Object.keys({ ...pages, ...extra }).find(
		(k) => (pages[k] ?? extra[k]!).name === name || k === name
	);
	const kinds = ['read', 'queries', 'write', 'records'] as const;
	if (!id) {
		check(
			opts.entry &&
				/^[A-Z][a-zA-Z0-9]+Page$/.test(name) &&
				kinds.every((k) => k === 'records' || opts[k] !== undefined) &&
				!opts.user,
			'New pages require a design, entry and explicit permissions'
		);
		id = name.slice(0, -4).toLowerCase();
		check(
			safe(id) &&
				!Object.hasOwn(pages, id) &&
				['workspace', 'project'].includes(opts.scope ?? 'workspace'),
			'Invalid page or scope'
		);
		check(
			/^packages\/[\w-]+\/src\/[\w/-]+\.svelte$/.test(opts.entry),
			'Expected an existing component'
		);
		local(root, opts.entry);
		local(root, 'designs/engine-pages/' + id + '.json');
		pages[id] = { name, entry: opts.entry, scope: opts.scope ?? 'workspace' };
		policy.data.pages[id] = { read: [], queries: [], write: [] };
	} else check(!opts.entry && !opts.scope, 'Page already registered');
	const grants = policy.data.pages[id];
	check((!opts.route && !opts.method && !opts.params) || opts.bind, 'Expected --bind');
	if (opts.bind) {
		check(
			!opts.user &&
				safe(opts.bind) &&
				!Object.hasOwn(operations, opts.bind) &&
				!sources.includes(opts.bind),
			'Expected a new operation'
		);
		check(
			opts.route &&
				/^\/api\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(opts.route) &&
				!/^\/api\/(auth|hub-home)(\/|$)/.test(opts.route),
			'Expected a fixed non-auth service route'
		);
		check(
			opts.method && ['GET', 'POST', 'DELETE'].includes(opts.method),
			'Expected GET, POST or DELETE'
		);
		const path = local(root, 'packages/hub/src/routes' + opts.route + '/+server.ts');
		check(
			new RegExp('^export (?:const|(?:async )?function) ' + opts.method + '\\b', 'm').test(
				readFileSync(path, 'utf8')
			),
			'Missing handler'
		);
		check(
			!Object.values(operations).some((v) => {
				const r = v as { path: string; method: string };
				return r.path === opts.route && r.method === opts.method;
			}),
			'Operation already registered'
		);
		operations[opts.bind] = {
			method: opts.method,
			path: opts.route,
			query: csv(opts.params ?? 'none')
		};
	}
	const actor = opts.user;
	const users = policy.data.users;
	if (actor !== undefined) {
		check(
			/^[a-zA-Z0-9][\w.:-]{0,190}$/.test(actor) &&
				!Object.hasOwn(Object.prototype, actor) &&
				actor !== 'prototype',
			'Invalid account'
		);
		if (kinds.some((k) => opts[k] !== undefined)) {
			const previous = users[actor]?.[id] ?? [];
			const values = kinds.flatMap((k) => {
				const list =
					opts[k] !== undefined
						? csv(opts[k]!)
						: previous.filter((x: string) => (grants[k] ?? []).includes(x));
				check(
					list.every((x: string) => (grants[k] ?? []).includes(x)),
					'User exceeds page policy'
				);
				return list;
			});
			(users[actor] ??= {})[id] = values;
		}
	} else for (const k of kinds) if (opts[k] !== undefined) grants[k] = csv(opts[k]!);
	if (opts.bind)
		check(
			[...grants.queries, ...grants.write].includes(opts.bind),
			'Grant the new operation in the same plan'
		);
	pageOperations(operations);
	const db = databasePlan(configFile(root, 'database').data);
	const access = pageAccess(policy.data, sources, operations, db.fields);
	const result = actor ? access.authorize({ page: id }, { actor, owner: actor }) : grants;
	return {
		...save([routes, policy], opts.apply),
		page: id,
		...(pages[id] ?? {
			name: extra[id]!.name,
			entry: 'designs/page-views/' + id + '.json',
			scope: 'workspace'
		}),
		grants: result,
		available: { read: sources, operations, records: db.fields },
		...(actor
			? { account: actor, otherPages: 'Only explicitly granted pages remain available.' }
			: {})
	};
}

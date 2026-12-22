// Local CLI adapter. Project policy and operations are supplied here, outside the engine.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, realpathSync, existsSync, readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { ExpectedCliError } from '../src/core/errors';
import { pageData, type Origin, type View } from '../packages/engine/src/index';
import { checkPage } from '../packages/engine/src/pictures';
import { comparePixels } from './shared-checks/checkUnitPixels';
import { defaultPlan, buildPlan, digest, layoutFor, pageScenario } from './buildSpike';
import { outputFor } from './layoutSpike';
import { mockData, publishPlan } from './renderSpike';
import { plan, pageBrief } from './plannerSpike';
import { componentSnapshot } from '../packages/engine/src/design';
import { componentRules } from './componentSpike';
import { plansData } from './pageDataSpike';

const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
const save = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, 2));
type Recipe = { plans: View[]; detail: View[]; catalog: object };
function localPlan(out: string, recipe: Recipe) {
	const name: string = mockData(out).name;
	const local = { local: 'Presentation' };
	const field = (...fields: string[]): Origin => ({ fields });
	const schema = ['id', 'title', 'description', 'category', 'status', 'progress', 'summary'].map(
		(key) => ({
			key,
			label: key,
			grant: 'device',
			write: 'never' as const
		})
	);
	const data = pageData('mock', 'local store', schema, [
		{
			name,
			view: recipe.plans,
			bindings: {
				page: local,
				scope: local,
				alerts: local,
				mock: local,
				account: local,
				navigate: local,
				title: local,
				summary: field('summary'),
				filter: local,
				toggle: local,
				tone: local,
				loading: local,
				empty: local,
				emptyTitle: local,
				emptyHint: local,
				items: field('id', 'progress'),
				'items[].id': field('id'),
				'items[].title': field('title'),
				'items[].open': local,
				'items[].description': field('description'),
				'items[].category': field('category'),
				'items[].status': field('status'),
				'items[].tone': field('status', 'progress'),
				'items[].measured': field('progress'),
				'items[].progress': field('progress'),
				'items[].percent': field('progress')
			}
		},
		{
			name: 'Detail',
			view: recipe.detail,
			bindings: {
				title: field('title'),
				visible: local,
				variant: local,
				close: local,
				description: field('description'),
				status: field('status'),
				tone: field('status', 'progress')
			}
		}
	]);
	return {
		version: 1,
		page: name,
		pageChecks: pageScenario(mockData(out).items),
		design: digest(out),
		layout: layoutFor(out),
		factory: null,
		components: recipe,
		data,
		source: 'client',
		outbound: [],
		actions: {
			'StatusLabel.onOpen': 'toggle hideCompleted',
			'ItemCard.onOpen': 'open detail',
			'Modal.onClose': 'close detail'
		}
	};
}

async function smoke(out: string, checks: unknown) {
	const { chromium } = await import('playwright-core');
	const browser = await chromium.launch();
	try {
		const page = await browser.newPage({ offline: true });
		const errors: string[] = [];
		page.on('pageerror', (e) => errors.push(e.message));
		page.setDefaultTimeout(5000);
		const pictures = await checkPage(page, pathToFileURL(out + '/built.html').href, checks, {
			references: out + '/references',
			candidates: out + '/pictures',
			compare: comparePixels
		});
		assert.deepEqual(errors, []);
		return pictures;
	} finally {
		await browser.close();
	}
}

export async function composeWorkflow(
	stage: string,
	page: string,
	options: { plan?: string; database?: string; json?: boolean },
	root = process.cwd()
) {
	const source = realpathSync(fileURLToPath(new URL('../', import.meta.url)));
	if (realpathSync(root) !== source || realpathSync('.') !== source)
		throw new ExpectedCliError('Use the isolated Harness checkout.');
	const out = outputFor(page);
	const builtin = out === outputFor('Plans');
	if (!existsSync(out + '/design.html')) throw new ExpectedCliError('Run design compose first.');
	const recipe: Recipe & { kind?: string; rules?: unknown } = read(out + '/recipe.json');
	if (recipe.kind === 'hub') {
		if (options.plan || options.database)
			throw new ExpectedCliError('Hub migrations are local mock previews.');
		const { hubWorkflow } = await import('./hubSpike');
		console.log(JSON.stringify(await hubWorkflow(stage, page)));
		return;
	}
	const rules = componentRules(source);
	if (JSON.stringify(recipe.rules) !== JSON.stringify(componentSnapshot(rules, recipe.catalog)))
		throw new ExpectedCliError('Design components changed. Run design compose again.');
	const file = out + (builtin ? '/Plans.plan.json' : '/page.plan.json');
	const result: Record<string, unknown> = { page, stage };
	if (stage === 'plan') {
		if (builtin) {
			const found = plan(pageBrief);
			if (found.action !== 'reuse' || found.factory?.name !== 'PlansFactory')
				throw new ExpectedCliError('Review the factory selection.');
			const data = plansData(found.factory.name, recipe.plans, recipe.detail);
			await publishPlan(out, data.query);
			save(out + '/factory.json', found);
			save(out + '/page-data.json', data);
			const saved = defaultPlan();
			save(file, saved);
			execFileSync('bun', ['scripts/designSpikeReview.ts', '--emit-only'], { stdio: 'pipe' });
			Object.assign(result, {
				factory: saved.factory,
				factoryTests: saved.factoryTests.map((f) => ({ name: f.name, cases: f.tests.length })),
				select: data.query.select,
				review: out + '/review.html#plan'
			});
		} else {
			const saved = localPlan(out, recipe);
			const discovery = plan({
				goal: 'Display ' + saved.page + ' records and details in a filterable list.'
			});
			save(out + '/factory.json', discovery);
			save(file, saved);
			Object.assign(result, {
				source: saved.source,
				select: saved.data.query.select,
				outbound: saved.outbound,
				candidates: discovery.shortlist.map((c) => c.name),
				factory: 'No backend contract selected'
			});
		}
		result.file = file;
	} else if (stage === 'build') {
		if (!existsSync(file) || read(file).design !== digest(out))
			throw new ExpectedCliError('Missing or stale plan. Run plan compose.');
		const saved = read(options.plan ?? file);
		let html: string;
		if (builtin) {
			const built = buildPlan(saved);
			if (!built.html) throw new ExpectedCliError('Missing modules ' + JSON.stringify(built.gaps));
			const { supplyFactory } = await import('./pageFactorySpike');
			result.factoryBuild = await supplyFactory(saved.workspace, source);
			html = built.html;
		} else {
			assert.deepEqual(
				saved,
				JSON.parse(JSON.stringify(localPlan(out, recipe))),
				'Unapproved changes to a local-only page'
			);
			html = readFileSync(out + '/design.html', 'utf8');
		}
		writeFileSync(out + '/built.html', html);
		save(out + '/built.plan.json', saved);
		result.file = out + '/built.html';
		result.source = builtin ? 'Plans simulation' : 'client mock';
	} else if (stage === 'test') {
		if (
			!existsSync(out + '/built.plan.json') ||
			read(out + '/built.plan.json').design !== digest(out)
		)
			throw new ExpectedCliError('Run build compose for this design.');
		const db = options.database;
		if (db && (!builtin || !['sqlite', 'postgresql', 'both'].includes(db)))
			throw new ExpectedCliError('Only Plans supports sqlite, postgresql or both.');
		const saved = read(out + '/built.plan.json');
		const expected = builtin ? buildPlan(saved).html : readFileSync(out + '/design.html', 'utf8');
		assert(expected && readFileSync(out + '/built.html', 'utf8') === expected, 'Stale build');
		if (builtin) {
			const { checkPageFactories } = await import('./factoryContractsSpike');
			const checks = await checkPageFactories(saved);
			const report = out + '/factory-tests.json';
			save(report, checks);
			result.factoryTests = { passed: checks.passed, total: checks.total, report };
			if (!checks.passed) {
				const failures = checks.results
					.filter((r) => !r.passed)
					.map((r) => r.factory + ' / ' + r.name + ' (' + r.failed.join(', ') + ')');
				throw new ExpectedCliError('Factory checks failed. ' + failures.join(' | '));
			}
		}
		if (!builtin)
			assert.deepEqual(
				saved,
				JSON.parse(JSON.stringify(localPlan(out, recipe))),
				'Stale local plan'
			);
		result.pictures = await smoke(out, saved.pageChecks);
		result.browser = 'passed';
		if (db) {
			result.databaseChecks = execFileSync(
				'bun',
				['scripts/databaseSpikeTest.ts', ...(db === 'both' ? [] : [db])],
				{ encoding: 'utf8', stdio: 'pipe' }
			)
				.trim()
				.split('\n');
		}
	} else throw new ExpectedCliError('Unknown composition stage.');
	console.log(JSON.stringify(result, null, options.json ? undefined : 2));
}

export function builtPages() {
	const root = outputFor('Plans');
	const pages = root + '/pages';
	const choices = existsSync(pages)
		? readdirSync(pages, { withFileTypes: true })
				.filter((d) => d.isDirectory() && /^[A-Za-z][A-Za-z0-9-]{0,60}$/.test(d.name))
				.map((d) => d.name)
		: [];
	return ['Plans', ...choices]
		.filter((name) => existsSync(outputFor(name) + '/built.plan.json'))
		.map((name) => {
			const candidate = read(outputFor(name) + '/built.plan.json').page;
			if (outputFor(candidate) !== outputFor(name))
				throw new ExpectedCliError('Misplaced page plan.');
			return candidate as string;
		});
}
export async function testBuiltPages(page?: string, database?: string) {
	const targets = page ? [page] : database ? ['Plans'] : builtPages();
	for (const target of targets) await composeWorkflow('test', target, { database, json: true });
}

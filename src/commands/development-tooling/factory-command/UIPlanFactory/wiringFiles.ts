import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { z } from 'zod';
import { designPath } from '../../../../../packages/hub/src/lib/explorer/readPartContractAndMedia';
import { toPascalCase } from '../../../../core/case';
import type { FactoryJsonRecord } from '../factoryBuild.types';
import { discoverComponents } from '../uiWiringDiscovery';
import { coverage, wiring } from '../uiWiringPlan';
import { proposeUiWiring } from '../uiWiringPropose';
import { resolveOwner } from '../uiWiringRegistry';

const name = z.string().regex(/^[A-Za-z][\w-]{0,95}$/);
const names = z.array(name).default([]);
const pagesSchema = z.object({
	pages: z.record(
		z.string(),
		z.object({ name: z.string(), own: z.object({ a: names, s: names }).optional() })
	)
});
const designSchema = z.object({
	name,
	steps: z.array(
		z.object({
			id: name,
			summary: z.string(),
			inputs: z.array(z.string()).default([]),
			outputs: z.array(z.string()).default([]),
			outsideActions: z.array(z.string()).default([])
		})
	)
});
const planPath = z.string().regex(/^(?:[\w-]+\/)*plan\.json$/);
const read = (root: string, path: string): unknown =>
	JSON.parse(readFileSync(join(root, path), 'utf8'));

/** Factories named as the page's own in the Hub contract. No other factory can be bound. */
function ownFactories(root: string, page: string) {
	const { pages } = pagesSchema.parse(read(root, designPath));
	const own = Object.entries(pages).find(
		([, entry]) => toPascalCase(entry.name) + 'Page' === page
	)?.[1].own;
	if (!own) throw Error(`The Hub contract lists no page ${page}`);
	return [...own.a, ...own.s];
}

function describeFactory(root: string, factory: string) {
	const path = `designs/factories/${factory}/factory.json`;
	if (!existsSync(join(root, path))) return { name: factory, designed: false, steps: [] };
	const { steps } = designSchema.parse(read(root, path));
	return {
		name: factory,
		designed: true,
		steps: steps.map(({ id, summary, inputs, outputs, outsideActions }) => {
			// The hash covers the step's code, so one port is enough to ask for it.
			const [port, kind] = inputs.length ? [inputs[0], 'action'] : [outputs[0] ?? '', 'field'];
			const built = existsSync(
				join(root, `output/built-factories/${factory}/steps/${id}/${id}.ts`)
			);
			const owner = built ? resolveOwner(root, { factory, step: id, port, kind }) : null;
			return { id, summary, inputs, outputs, outsideActions, owner };
		})
	};
}

const row = z.looseObject({
	selector: z.string().optional(),
	action: z.string().optional(),
	field: z.string().optional(),
	args: z.array(z.string()).optional(),
	attributes: z.record(z.string(), z.unknown()).optional()
});

/** The prototype's own name for a control. Its values, as in `task:t1`, are sample data. */
function ownName(rows: z.infer<typeof row>[], kind: string, selector: string) {
	const found = rows.find((entry) => entry.selector === selector);
	const key = kind === 'field' ? 'field' : 'action';
	const given = found?.[key] ?? found?.attributes?.['data-' + key];
	const text = typeof given === 'string' ? given.split(':')[0] : undefined;
	return { name: text, args: found?.args ?? [] };
}

/** Every control and field of the page, with the component and prop that own it. */
function pageControls(root: string, page: string, request: FactoryJsonRecord) {
	const input = {
		name: page,
		kind: 'page',
		'DOM element inventory': request.inventory,
		'plan-sections output': request.sections,
		'plan-shared output': request.shared
	};
	const own = discoverComponents(root, input, [{ component: page }]);
	const componentPath = own.find((path) => path.endsWith(`/${page}.svelte`));
	const rows = z.array(row).catch([]).parse(request.inventory);
	const { bindings } = proposeUiWiring(root, { ...input, componentPath });
	return bindings.map((item) => {
		const { kind, selector, label, component, prop } = item;
		const named = ownName(rows, kind, selector);
		return {
			id: `${kind} ${selector}`,
			...{ kind, selector, label, component, prop },
			name: named.name ?? prop,
			args: named.args,
			list: item.list ?? null,
			route: kind === 'route' ? item.step : null
		};
	});
}

const prototypePlan = 'output/build-plans/prototypes/harness-hub/plan.json';

/** One folder per page beside the approved plan, which itself never changes. */
function pageFiles(root: string, page: string, request: FactoryJsonRecord) {
	const plan = planPath.parse(request.planPath ?? prototypePlan);
	const beside = dirname(plan);
	const dir = basename(beside) === page ? beside : join(beside, page);
	const data = existsSync(join(root, plan)) ? read(root, plan) : {};
	const { name: target } = z.looseObject({ name: z.string().default(page) }).parse(data);
	return { target, chosen: join(dir, 'page-bindings.json'), wiring: join(dir, 'ui-wiring.json') };
}

/** `wiring-files:read`: the page's controls, its own steps and the bindings made earlier. */
export function readWiringFiles(root: string, request: FactoryJsonRecord) {
	const page = name.parse(request.page);
	const { chosen } = pageFiles(root, page, request);
	return {
		page,
		controls: pageControls(root, page, request),
		factories: ownFactories(root, page).map((factory) => describeFactory(root, factory)),
		earlier: existsSync(join(root, chosen)) ? z.array(z.unknown()).parse(read(root, chosen)) : []
	};
}

const bound = z.looseObject({
	...{ id: z.string(), kind: z.enum(['action', 'field', 'route']), selector: z.string() },
	...{ label: z.string(), component: z.string(), prop: z.string() },
	...{ factory: z.string(), step: z.string(), port: z.string(), source: z.string() },
	list: z.unknown(),
	route: z.string().nullable()
});

/** A link and a control that only changes the view call no step: both are routes to the build. */
function wiringRow({ list, route, id: _id, source: _source, ...entry }: z.infer<typeof bound>) {
	const kind = entry.factory === 'route' ? ('route' as const) : entry.kind;
	return { ...entry, kind, ...(list ? { list } : {}), ...(route ? { route } : {}) };
}

/** `wiring-files:write`: the page's wiring with the present hashes, and who chose each binding. */
export function writeWiringFiles(root: string, request: FactoryJsonRecord) {
	const page = name.parse(request.page);
	const files = pageFiles(root, page, request);
	const bindings = z
		.array(bound)
		.parse(request.bindings)
		.map((entry) => ({ ...entry, ...resolveOwner(root, wiringRow(entry)) }));
	const missing = bindings.filter((entry) => entry.factory !== 'route' && !entry.moduleSha256);
	if (missing.length) throw Error('Not built: ' + missing.map(({ label }) => label).join(', '));
	const rows = bindings.map(wiringRow);
	const data = wiring.parse({
		version: 1,
		target: files.target,
		kind: 'page',
		inventory: rows.map(({ kind, selector, label, ...entry }) => ({
			...{ kind, selector, label },
			...('list' in entry ? { list: entry.list } : {})
		})),
		bindings: rows,
		states: proposeUiWiring(root, { name: page, kind: 'page' }).states,
		issues: []
	});
	const issues: string[] = [];
	coverage(data.inventory, data, issues);
	if (issues.length) throw Error(issues.join('; '));
	mkdirSync(join(root, dirname(files.wiring)), { recursive: true });
	writeFileSync(join(root, files.chosen), JSON.stringify(bindings, null, '\t') + '\n');
	writeFileSync(join(root, files.wiring), JSON.stringify(data, null, '\t') + '\n');
	return { path: files.wiring, bindings };
}

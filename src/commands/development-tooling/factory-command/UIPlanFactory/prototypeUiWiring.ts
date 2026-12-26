import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { toCamelCase, toKebabCase, toPascalCase } from '../../../../core/case';
import { discoverComponents, type DiscoveredFactory } from '../uiWiringDiscovery';
import { STATE_TEMPLATES, toSveltePath } from '../uiWiringGuard';
import { inventoryItems } from '../uiWiringInventory';
import { matchFactory, wiringTokens } from '../uiWiringMatch';
import { planUi, uiStates, wiring } from '../uiWiringPlan';
import { resolveOwner } from '../uiWiringRegistry';
import { resolveRawInventory } from './prototypeUiWiringInventory';
import type { PrototypePageDesign, PrototypeWiringRequest } from './prototypeUiWiring.types';

export type { PrototypePageDesign, PrototypeWiringRequest };

const DEFAULT_CONTRACTS = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';
const hubContractsSchema = z.object({
	pages: z.record(
		z.string(),
		z.object({
			name: z.string(),
			own: z.object({
				a: z.array(z.string()).default([]),
				s: z.array(z.string()).default([]),
				c: z.array(z.string()).default([])
			})
		})
	)
});
const segment = z.string().regex(/^[A-Za-z][\w-]{0,95}$/);
const factorySpecSchema = z.object({
	name: z.string(),
	steps: z.array(
		z.object({
			id: segment,
			inputs: z.array(z.string()).default([]),
			outputs: z.array(z.string()).default([])
		})
	)
});

export function loadPageDesignFactories(
	root: string,
	pageName: string,
	contractsPath = DEFAULT_CONTRACTS
): PrototypePageDesign | undefined {
	const file = join(root, contractsPath);
	if (!existsSync(file)) return undefined;
	const { pages } = hubContractsSchema.parse(JSON.parse(readFileSync(file, 'utf8')));
	const entries = Object.entries(pages);
	const exact = entries.find(([, row]) => toPascalCase(row.name) + 'Page' === pageName);
	const match =
		exact ?? entries.find(([, row]) => 'Hub' + toPascalCase(row.name) + 'Page' === pageName);
	if (!match) return undefined;
	const [route, row] = match;
	return {
		route,
		appFactories: [...row.own.a],
		serverFactories: [...row.own.s],
		components: [...row.own.c]
	};
}

function loadDesignFactorySpecs(root: string, names: readonly string[]): DiscoveredFactory[] {
	const specs: DiscoveredFactory[] = [];
	for (const name of [...new Set(names)]) {
		segment.parse(name);
		const specPath = join(root, 'designs/factories', name, 'factory.json');
		if (!lstatSync(specPath, { throwIfNoEntry: false })?.isFile()) continue;
		const parsed = factorySpecSchema.safeParse(JSON.parse(readFileSync(specPath, 'utf8')));
		if (!parsed.success || parsed.data.name !== name) continue;
		const steps = parsed.data.steps.map((step) => ({
			...step,
			built: Boolean(
				lstatSync(join(root, 'output/built-factories', name, 'steps', step.id, step.id + '.ts'), {
					throwIfNoEntry: false
				})?.isFile()
			)
		}));
		specs.push({ name: parsed.data.name, source: 'design', steps });
	}
	return specs;
}

function resolvePageComponent(root: string, pageName: string, explicit?: string): string {
	if (explicit) return explicit;
	const hubPath = `packages/reports/src/components/projects-sessions/hub-home/${pageName}.svelte`;
	if (existsSync(join(root, hubPath))) return hubPath;
	return (
		discoverComponents(root, {}, [{ component: pageName }])[0] ?? toSveltePath(pageName, 'page')
	);
}

const PROP_FALLBACK = { action: 'onAction', field: 'value', route: 'goRoute' } as const;

function uniqueProp(used: Set<string>, raw: string, kind: 'action' | 'field' | 'route'): string {
	const fallback = PROP_FALLBACK[kind];
	const cleaned = toCamelCase(raw.replace(/[^A-Za-z0-9]+/g, ' ').trim());
	const safe =
		/^[A-Za-z_$]/.test(cleaned) && !['constructor', 'prototype', '__proto__'].includes(cleaned);
	const base = safe ? cleaned.slice(0, 72) : fallback;
	let candidate = base;
	for (let n = 2; used.has(candidate); n += 1) candidate = base + String(n);
	used.add(candidate);
	return candidate;
}

function exactPortMatch(
	specs: readonly DiscoveredFactory[],
	kind: 'action' | 'field',
	label: string
) {
	const needle = label.trim().toLowerCase();
	const kebab = toKebabCase(needle);
	for (const fac of specs) {
		for (const step of fac.steps) {
			const ports = kind === 'action' ? step.inputs : step.outputs;
			const port = ports.find((p) => p.toLowerCase() === needle || p.toLowerCase() === kebab);
			if (port) return { factory: fac.name, step: step.id, port };
		}
	}
	return undefined;
}

const builtOnly = (list: readonly DiscoveredFactory[]) =>
	list
		.map((fac) => ({ ...fac, steps: fac.steps.filter((s) => s.built) }))
		.filter((fac) => fac.steps.length > 0);

function matchAllowedOwner(
	root: string,
	item: { kind: 'action' | 'field'; label: string; selector: string },
	prop: string,
	specs: { app: DiscoveredFactory[]; server: DiscoveredFactory[]; pageName: string }
) {
	const elementText = `${item.label} ${item.selector} ${prop}`;
	const own = new Set(wiringTokens(elementText));
	const ctx = new Set([...own, ...wiringTokens(specs.pageName)]);
	const meta = { kind: item.kind, elementText, target: specs.pageName };
	const builtApp = builtOnly(specs.app);
	const builtServer = builtOnly(specs.server);
	const match =
		exactPortMatch(builtApp, item.kind, item.label) ??
		exactPortMatch(builtServer, item.kind, item.label) ??
		matchFactory(builtApp, own, ctx, meta) ??
		matchFactory(builtServer, own, ctx, meta) ??
		matchFactory(specs.app, own, ctx, meta) ??
		matchFactory(specs.server, own, ctx, meta);
	if (!match) return { issue: undefined, owner: undefined };
	try {
		const resolved = resolveOwner(root, { ...match, kind: item.kind });
		if (!resolved.moduleSha256 || !resolved.definitionSha256)
			return {
				owner: undefined,
				issue: `Unbuilt factory ${match.factory}.${match.step} for ${item.kind} ${item.selector}`
			};
		return { owner: match, issue: undefined };
	} catch {
		return {
			owner: undefined,
			issue: `Unverified factory ${match.factory}.${match.step}/${match.port} for ${item.kind} ${item.selector}`
		};
	}
}

export function generatePrototypePageWiring(req: PrototypeWiringRequest) {
	const design = req.designFactories
		? { appFactories: req.designFactories.app, serverFactories: req.designFactories.server ?? [] }
		: loadPageDesignFactories(req.root, req.pageName, req.contractsPath);
	const appSpecs = loadDesignFactorySpecs(req.root, design?.appFactories ?? []);
	const serverSpecs = loadDesignFactorySpecs(req.root, design?.serverFactories ?? []);
	const rawInventory = resolveRawInventory(req, [...appSpecs, ...serverSpecs]);
	const items = inventoryItems(rawInventory);
	const component = resolvePageComponent(req.root, req.pageName, req.componentPath);
	const usedProps = new Set<string>();
	const extraIssues = design ? [] : [`No design factory list found for ${req.pageName}`];
	if (!items.length) extraIssues.push('No prototype controls or fields found for ' + req.pageName);
	const specs = { app: appSpecs, server: serverSpecs, pageName: req.pageName };
	const bindings = items.flatMap((item) => {
		const prop = uniqueProp(usedProps, item.label || item.selector, item.kind);
		if (item.kind === 'route')
			return [
				{
					...item,
					component,
					prop,
					factory: 'route',
					step: item.route ?? '/' + toKebabCase(item.label || prop),
					port: 'navigate'
				}
			];
		const targetItem = { kind: item.kind, label: item.label, selector: item.selector };
		const { owner, issue } = matchAllowedOwner(req.root, targetItem, prop, specs);
		if (issue) extraIssues.push(issue);
		return owner ? [{ ...item, component, prop, ...owner }] : [];
	});
	const states = uiStates.map((name) => {
		const [when, shows] = STATE_TEMPLATES[name];
		return { name, when: when.replace('%s', `${req.pageName} page`), shows };
	});
	const built = planUi(req.root, req.target, rawInventory, { bindings, states });
	return wiring.parse({ ...built, kind: 'page', issues: [...extraIssues, ...built.issues] });
}

export function writePrototypePageWiring(outDir: string, req: PrototypeWiringRequest) {
	segment.parse(req.pageName);
	const plan = generatePrototypePageWiring(req);
	const file = join(outDir, req.pageName, 'ui-wiring.json');
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(file, JSON.stringify(plan, null, 2) + '\n');
	return { file, wiring: plan };
}

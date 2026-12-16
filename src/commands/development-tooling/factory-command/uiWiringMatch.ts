// @harness-uid u_kw7hf3onif
import { readLocal } from './uiWiringEndpoints';
import { readModels } from './uiWiringRegistry';
import {
	endpointToFactoryStep,
	type DiscoveredEndpoint,
	type DiscoveredFactory
} from './uiWiringDiscovery';
import { isDestructiveStepMatch, isEligibleFactoryPort, isMetaFactory } from './uiWiringGuard';

export function wiringTokens(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((t) => t.length > 1);
}

const overlap = (list: string[], set: Set<string>) => list.filter((t) => set.has(t)).length;

function scoreCandidate(
	ownTokens: Set<string>,
	contextTokens: Set<string>,
	fac: DiscoveredFactory,
	step: { id: string; port: string; built?: boolean }
): number {
	const portNorm = wiringTokens(step.port);
	const portHits = overlap(portNorm, ownTokens);
	const stepHits = overlap(wiringTokens(step.id), ownTokens);
	if (!portHits && !stepHits) return 0;
	let score =
		portHits * 4 +
		stepHits * 2 +
		overlap(wiringTokens(fac.name.replace(/Factory$/, '')), contextTokens) * 2;
	if (portNorm.length && portHits === portNorm.length) score += 10;
	return score + (step.built || fac.source === 'design' ? 1 : 0);
}

function bestStepMatch(
	fac: DiscoveredFactory,
	own: Set<string>,
	ctx: Set<string>,
	meta: { kind: 'action' | 'field'; elementText: string; domainHits: number }
) {
	let best: { factory: string; step: string; port: string; score: number } | undefined;
	for (const step of fac.steps) {
		for (const portName of meta.kind === 'action' ? step.inputs : step.outputs) {
			const blocked =
				meta.kind === 'action' &&
				isDestructiveStepMatch(meta.elementText, `${step.id} ${portName}`);
			if (!isEligibleFactoryPort(wiringTokens(portName), own, meta.domainHits, blocked)) continue;
			const score = scoreCandidate(own, ctx, fac, {
				id: step.id,
				port: portName,
				built: step.built
			});
			if (score >= 4 && (!best || score > best.score))
				best = { factory: fac.name, step: step.id, port: portName, score };
		}
	}
	return best;
}

export function matchFactory(
	factories: DiscoveredFactory[],
	own: Set<string>,
	ctx: Set<string>,
	meta: { kind: 'action' | 'field'; elementText: string; target: string }
) {
	let best: { factory: string; step: string; port: string; score: number } | undefined;
	for (const fac of factories) {
		if (isMetaFactory(fac.name, meta.target)) continue;
		const domainHits = overlap(wiringTokens(fac.name.replace(/Factory$/, '')), ctx);
		const hit = bestStepMatch(fac, own, ctx, { ...meta, domainHits });
		if (hit && (!best || hit.score > best.score)) best = hit;
	}
	return best ? { factory: best.factory, step: best.step, port: best.port } : undefined;
}

export function matchEndpoint(
	endpoints: DiscoveredEndpoint[],
	ownTokens: Set<string>,
	meta: { kind: 'action' | 'field'; prop: string; elementText: string; target: string }
) {
	const { kind, prop, elementText, target } = meta;
	let best: { endpoint: DiscoveredEndpoint; score: number } | undefined;
	for (const ep of endpoints) {
		if (/^\/api\/report/i.test(ep.path) && !/report/i.test(target)) continue;
		const epTokens = wiringTokens(ep.path);
		const singular = epTokens.filter(
			(t) => t.endsWith('s') && ownTokens.has(t.slice(0, -1))
		).length;
		const score = overlap(epTokens, ownTokens) + singular;
		if (score > 0 && (!best || score > best.score)) best = { endpoint: ep, score };
	}
	if (!best) return undefined;
	const candidate = endpointToFactoryStep(best.endpoint, kind, prop);
	if (
		kind === 'action' &&
		isDestructiveStepMatch(elementText, `${candidate.step} ${candidate.port}`)
	)
		return undefined;
	return candidate;
}

// A project page's route parameters and data are not controls in the DOM.
export function projectFields(
	root: string,
	target: string,
	component: string,
	requirements: unknown
) {
	if (typeof requirements !== 'string') return [];
	const props = /\bProps\s+([^.]+)/i.exec(requirements)?.[1]?.split(/\W+/) ?? [];
	const fields = [
		{
			kind: 'field',
			component,
			selector: 'main',
			label: 'Project ID',
			prop: 'projectId',
			factory: 'route',
			step: 'route-param',
			port: 'projectId',
			apiRequest: 'local only'
		}
	];
	const models = readModels(root);
	for (const [prop, factory, port, selector] of projectReads) {
		if (!props.includes(prop)) continue;
		const hit = models.find((row) => row.name === factory && row.outputs.includes(port));
		if (!hit) throw Error('Unresolved project read: ' + factory + '.' + port);
		fields.push({
			kind: 'field',
			component,
			selector,
			label: prop,
			prop,
			factory,
			step: hit.step,
			port,
			apiRequest: factory
		});
	}
	if (target === 'ProjectFactories')
		fields.push({
			kind: 'field',
			component: 'packages/reports/src/built/components/PageHeading.svelte',
			selector: 'h1',
			label: 'Page heading',
			prop: 'title',
			factory: 'ui-local',
			step: 'title',
			port: 'title',
			apiRequest: 'local only'
		});
	return fields;
}

const projectReads = [
	['project', 'ReadProject', 'project', 'main h1'],
	['counts', 'ReadPartsOverview', 'overview', 'main .stat'],
	['pages', 'ReadPartsList', 'items', 'main .tile'],
	['factories', 'ReadPartsList', 'items', 'main .card']
];

export function componentFields(root: string, target: string, component: string) {
	if (
		target !== 'HubQuotaRing' ||
		component !== 'packages/reports/src/built/components/HubQuotaRing.svelte'
	)
		return [];
	const script = readLocal(root, component).match(/<script\b[^>]*>([\s\S]*?)<\/script>/)?.[1] ?? '';
	if (
		!/let\s*\{\s*view\s*\}\s*:\s*\{\s*view:\s*ReturnType<typeof quotaRing>\s*\}\s*=\s*\$props\(\)/.test(
			script
		)
	)
		return [];
	const model = readModels(root).find(
		(row) => row.name === 'ReadQuota' && row.outputs.includes('quota')
	);
	if (!model) throw Error('Unresolved quota read: ReadQuota.quota');
	return [
		{
			kind: 'field',
			component,
			selector: 'div.big',
			label: 'Quota remaining',
			prop: 'view',
			factory: model.name,
			step: model.step,
			port: 'quota',
			apiRequest: 'GET /api/status/quota'
		}
	];
}

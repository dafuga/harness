import { toKebabCase, toPascalCase } from '../../../core/case';
import {
	endpointToFactoryStep,
	type DiscoveredEndpoint,
	type DiscoveredFactory
} from './uiWiringDiscovery';
import {
	isDestructiveStepMatch,
	isEligibleFactoryPort,
	isMetaFactory
} from './uiWiringGuard';
import { overlap, tokens } from './uiWiringProposeProps';

export const SHELL_TYPED_OWNERS: Record<string, { factory: string; step: string; port: string }> = {
	'field accountIdentityNameAvatar': { factory: 'ReadSession', step: 'read-session', port: 'request' },
	'field activeScopeWorkPersonal': { factory: 'ui-local', step: 'read-active-scope', port: 'scope' },
	'action workScope': { factory: 'SetScope', step: 'set-scope', port: 'scope' },
	'action personalScope': { factory: 'SetScope', step: 'set-scope', port: 'scope' }
};

function portTokensOf(port: string): string[] {
	const list = tokens(port);
	return list.length > 1 && list[0] === 'on' ? list.slice(1) : list;
}

function scoreCandidate(
	ownTokens: Set<string>,
	contextTokens: Set<string>,
	fac: DiscoveredFactory,
	step: { id: string; port: string; built?: boolean }
): number {
	const portNorm = portTokensOf(step.port);
	const portHits = overlap(portNorm, ownTokens);
	const stepHits = overlap(tokens(step.id), ownTokens);
	if (!portHits && !stepHits) return 0;
	let score =
		portHits * 4 +
		stepHits * 2 +
		overlap(tokens(fac.name.replace(/Factory$/, '')), contextTokens) * 2;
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
			if (!isEligibleFactoryPort(portTokensOf(portName), own, meta.domainHits, blocked)) continue;
			const score = scoreCandidate(own, ctx, fac, { id: step.id, port: portName, built: step.built });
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
		const domainHits = overlap(tokens(fac.name.replace(/Factory$/, '')), ctx);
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
		const epTokens = tokens(ep.path);
		const singular = epTokens.filter((t) => t.endsWith('s') && ownTokens.has(t.slice(0, -1))).length;
		const score = overlap(epTokens, ownTokens) + singular;
		if (score > 0 && (!best || score > best.score)) best = { endpoint: ep, score };
	}
	if (!best) return undefined;
	const candidate = endpointToFactoryStep(best.endpoint, kind, prop);
	if (kind === 'action' && isDestructiveStepMatch(elementText, `${candidate.step} ${candidate.port}`)) {
		return undefined;
	}
	return candidate;
}

export function fallbackOwner(target: string, kind: 'action' | 'field', prop: string) {
	const domain = toPascalCase(target.replace(/[^A-Za-z0-9]+/g, ' ').trim()) || 'App';
	const factory = domain.endsWith('Factory') ? domain : domain + 'Factory';
	return {
		factory,
		step: `${kind === 'action' ? 'handle' : 'load'}-${toKebabCase(prop) || 'state'}`,
		port: prop
	};
}

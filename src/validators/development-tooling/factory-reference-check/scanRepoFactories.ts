// @harness-uid u_srmhlkz2lx
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { RepoFactoryInfo } from '../FactoryReferenceCheckValidator.types';
import {
	deriveFactorySide,
	detectPlannedMarker,
	extractApiRelayRoute,
	isRecord,
	toStringList
} from './parseMarkers';

const SOURCE_FACTORY_DIRS = [
	'packages/hub/src/lib/factories',
	'packages/reports/src/lib/projects-sessions/hub-home',
	'packages/tracker-hub/src/lib/projects-sessions/protocol',
	'packages/tracker-hub/src/lib/projects-sessions/backup'
];

function safeRead(path: string): string | undefined {
	try {
		return existsSync(path) && statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined;
	} catch {
		return undefined;
	}
}

function parseFactoryJson(name: string, text: string): RepoFactoryInfo {
	let parsed: Record<string, unknown> = {};
	try {
		const raw: unknown = JSON.parse(text);
		if (isRecord(raw)) parsed = raw;
	} catch {
		parsed = {};
	}
	const steps = Array.isArray(parsed.steps) ? parsed.steps.filter(isRecord) : [];
	const placements = [
		...new Set(
			steps.map((s) => (typeof s.placement === 'string' ? s.placement.trim() : '')).filter(Boolean)
		)
	].sort();
	const summary = typeof parsed.summary === 'string' ? parsed.summary : '';
	const relaysApiRoute = extractApiRelayRoute(summary);
	const iface = isRecord(parsed.interface) ? parsed.interface : {};
	const plannedReason = detectPlannedMarker(summary, parsed.planned, parsed.status);
	return {
		name,
		hasDesignJson: true,
		hasSourceFile: false,
		built: false,
		placements,
		side: deriveFactorySide(placements, relaysApiRoute),
		...(relaysApiRoute ? { relaysApiRoute } : {}),
		inputs: toStringList(iface.inputs),
		outputs: toStringList(iface.outputs),
		modules: toStringList(parsed.modules),
		summary,
		planned: Boolean(plannedReason),
		...(plannedReason ? { plannedReason } : {})
	};
}

function ensureFactory(map: Map<string, RepoFactoryInfo>, name: string): RepoFactoryInfo {
	const existing = map.get(name);
	if (existing) return existing;
	const created: RepoFactoryInfo = {
		name,
		hasDesignJson: false,
		hasSourceFile: false,
		built: false,
		placements: [],
		side: 'unknown',
		inputs: [],
		outputs: [],
		modules: [],
		summary: '',
		planned: false
	};
	map.set(name, created);
	return created;
}

function scanFactorySourceFiles(root: string, map: Map<string, RepoFactoryInfo>): void {
	for (const rel of SOURCE_FACTORY_DIRS) {
		const dir = join(root, rel);
		if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
		for (const entry of readdirSync(dir)) {
			if (!entry.endsWith('.ts') || entry.endsWith('.types.ts')) continue;
			const base = basename(entry, '.ts');
			if (/Factory$/i.test(base)) {
				const normalized = base.charAt(0).toUpperCase() + base.slice(1);
				ensureFactory(map, normalized).hasSourceFile = true;
			}
			const text = safeRead(join(dir, entry));
			if (!text) continue;
			for (const match of text.matchAll(
				/export\s+(?:class|function|const)\s+([A-Z][A-Za-z0-9]*Factory)\b/g
			)) {
				ensureFactory(map, match[1]).hasSourceFile = true;
			}
		}
	}
}

function parseDispatchFile(text: string): {
	workerFactories: Set<string>;
	priorNames: Map<string, string>;
	apiRoutes: Map<string, string[]>;
} {
	const workerFactories = new Set<string>();
	const priorNames = new Map<string, string>();
	const apiRoutes = new Map<string, string[]>();
	const handlersMatch = text.match(/const\s+WORKER_HANDLERS[^=]*=\s*\{([\s\S]*?)\};/);
	if (handlersMatch) {
		for (const m of handlersMatch[1].matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) {
			workerFactories.add(m[1]);
		}
	}
	const priorMatch = text.match(/const\s+priorNames[^=]*=\s*\{([\s\S]*?)\};/);
	if (priorMatch) {
		for (const m of priorMatch[1].matchAll(
			/([A-Z][A-Za-z0-9]*Factory)\s*:\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]/g
		)) {
			priorNames.set(m[1], m[2]);
			workerFactories.add(m[1]);
		}
	}
	for (const m of text.matchAll(
		/bind\(\s*['"]([A-Z][A-Za-z0-9]*Factory)['"]\s*,\s*\[([\s\S]*?)\]/g
	)) {
		const routes = [...m[2].matchAll(/['"]([^'"]+)['"]/g)].map((r) => r[1]);
		apiRoutes.set(m[1], [...(apiRoutes.get(m[1]) ?? []), ...routes]);
		workerFactories.add(m[1]);
	}
	return { workerFactories, priorNames, apiRoutes };
}

function isDirectory(path: string): boolean {
	return existsSync(path) && statSync(path).isDirectory();
}

function scanDesignAndBuilt(root: string, factories: Map<string, RepoFactoryInfo>): void {
	const designDir = join(root, 'designs/factories');
	if (isDirectory(designDir)) {
		for (const name of readdirSync(designDir).sort()) {
			const text = safeRead(join(designDir, name, 'factory.json'));
			if (text) factories.set(name, parseFactoryJson(name, text));
		}
	}
	const builtDir = join(root, 'output/built-factories');
	if (!isDirectory(builtDir)) return;
	for (const name of readdirSync(builtDir).sort()) {
		const dir = join(builtDir, name);
		if (!isDirectory(dir)) continue;
		if (existsSync(join(dir, 'steps')) || existsSync(join(dir, 'receipt.json'))) {
			ensureFactory(factories, name).built = true;
		}
	}
}

/** Scans designs/factories, output/built-factories, factory source files, and Worker dispatch wiring. */
export function scanRepoFactories(root: string): {
	factories: Map<string, RepoFactoryInfo>;
	workerFactories: Set<string>;
	priorNames: Map<string, string>;
	apiRoutes: Map<string, string[]>;
} {
	const factories = new Map<string, RepoFactoryInfo>();
	scanDesignAndBuilt(root, factories);
	scanFactorySourceFiles(root, factories);
	const dispatchText = safeRead(
		join(root, 'packages/hub/src/lib/factories/hubApiFactoryDispatch.ts')
	);
	const dispatch = dispatchText
		? parseDispatchFile(dispatchText)
		: {
				workerFactories: new Set<string>(),
				priorNames: new Map<string, string>(),
				apiRoutes: new Map<string, string[]>()
			};
	const trackerText = safeRead(
		join(root, 'packages/hub/src/lib/explorer/trackerFactoryConsumers.ts')
	);
	if (trackerText) {
		for (const m of trackerText.matchAll(/^\s*([A-Z][A-Za-z0-9]*Factory)\s*:/gm)) {
			dispatch.workerFactories.add(m[1]);
		}
	}
	return { factories, ...dispatch };
}

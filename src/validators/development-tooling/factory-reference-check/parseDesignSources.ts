// @harness-uid u_srmhlkz2lx
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import type {
	FactoryReferenceCheckOptions,
	ParsedDesignSpec
} from '../FactoryReferenceCheckValidator.types';
import { parsePrototypeHtml } from './parseDesignHtml';
import {
	parseDesignSheetJson,
	parseHubContractsJson,
	parsePrototypeBundleJson
} from './parseDesignSheets';
import { isRecord } from './parseMarkers';

const HUB_CONTRACTS_PATH = 'packages/reports/src/lib/projects-sessions/hub-home/hubContracts.json';

function safeJson(filePath: string): unknown {
	try {
		return JSON.parse(readFileSync(filePath, 'utf8'));
	} catch {
		return undefined;
	}
}

function appendParsed(
	spec: ParsedDesignSpec,
	source: string,
	pages: ParsedDesignSpec['pages'],
	componentProps?: Map<string, string[]>
): void {
	spec.sources.push(source);
	spec.pages.push(...pages);
	if (!componentProps) return;
	for (const [k, v] of componentProps.entries()) spec.componentProps.set(k, v);
}

function resolvePrototypeTarget(full: string): string {
	if (!statSync(full).isDirectory()) return full;
	const bundle = join(full, 'prototype.json');
	return existsSync(bundle) ? bundle : join(full, 'index.html');
}

function loadPrototypeFile(root: string, filePath: string, spec: ParsedDesignSpec): void {
	const full = resolve(root, filePath);
	if (!existsSync(full)) return;
	const target = resolvePrototypeTarget(full);
	if (!existsSync(target)) return;
	const rel = relative(root, target).replaceAll('\\', '/');
	if (target.endsWith('.json')) {
		const raw = safeJson(target);
		const pages = parsePrototypeBundleJson(raw, rel);
		if (pages.length) appendParsed(spec, rel, pages);
		else {
			const sheet = parseDesignSheetJson(raw, rel);
			appendParsed(spec, rel, sheet.pages, sheet.componentProps);
		}
		return;
	}
	const html = readFileSync(target, 'utf8');
	const parsed = parsePrototypeHtml(html, rel);
	appendParsed(spec, rel, parsed.pages, parsed.componentProps);
}

function loadDesignFolder(root: string, folder: string, spec: ParsedDesignSpec): void {
	const full = join(root, folder);
	if (!existsSync(full) || !statSync(full).isDirectory()) return;
	for (const entry of readdirSync(full).sort()) {
		if (!entry.endsWith('.json')) continue;
		const path = join(full, entry);
		const rel = relative(root, path).replaceAll('\\', '/');
		const parsed = parseDesignSheetJson(safeJson(path), rel);
		if (parsed.pages.length || parsed.componentProps.size) {
			appendParsed(spec, rel, parsed.pages, parsed.componentProps);
		}
	}
}

function isSafeRelativePath(path: string): boolean {
	return !path.startsWith('/') && !path.includes('..') && !path.includes('\\');
}

function findSnapshotInPlanDir(dir: string): string | undefined {
	const planPath = join(dir, 'plan.json');
	if (existsSync(planPath)) {
		const raw = safeJson(planPath);
		if (isRecord(raw) && typeof raw.snapshotPath === 'string') {
			const rel = raw.snapshotPath.trim();
			if (rel && isSafeRelativePath(rel) && existsSync(join(dir, rel))) {
				return join(dir, rel);
			}
		}
	}
	for (const candidate of [
		'prototype-snapshot.json',
		'prototype-snapshot.html',
		'prototype.json',
		'index.html'
	]) {
		const full = join(dir, candidate);
		if (existsSync(full) && statSync(full).isFile()) return full;
	}
	return undefined;
}

function loadStoredPrototypeSnapshots(root: string, spec: ParsedDesignSpec): void {
	for (const folder of ['output/build-plans/prototypes', 'output/prototypes']) {
		const base = join(root, folder);
		if (!existsSync(base) || !statSync(base).isDirectory()) continue;
		for (const entry of readdirSync(base).sort()) {
			const dir = join(base, entry);
			if (!statSync(dir).isDirectory()) continue;
			const snapshot = findSnapshotInPlanDir(dir);
			if (snapshot) loadPrototypeFile(root, relative(root, snapshot), spec);
		}
	}
}

function loadDefaultRepoDesigns(root: string, spec: ParsedDesignSpec): void {
	loadStoredPrototypeSnapshots(root, spec);
	const contractsFull = join(root, HUB_CONTRACTS_PATH);
	if (!existsSync(contractsFull)) return;
	const raw = safeJson(contractsFull);
	if (!isRecord(raw)) return;
	const parsed = parseHubContractsJson(raw, HUB_CONTRACTS_PATH);
	spec.standaloneFactories.push(...parsed.standaloneFactories);
	appendParsed(spec, HUB_CONTRACTS_PATH, parsed.pages);
}

/** Loads all relevant prototype snapshots and design sheet factory declarations for a workspace. */
export function loadDesignSpec(options: FactoryReferenceCheckOptions): ParsedDesignSpec {
	const { root } = options;
	const spec: ParsedDesignSpec = {
		sources: [],
		pages: [],
		standaloneFactories: [],
		componentProps: new Map()
	};
	if (options.prototypePath) loadPrototypeFile(root, options.prototypePath, spec);
	if (options.manifestPath) loadPrototypeFile(root, options.manifestPath, spec);
	for (const path of options.designPaths ?? []) loadPrototypeFile(root, path, spec);
	const hasExplicit = Boolean(options.prototypePath ?? options.designPaths?.length);
	if (!hasExplicit) loadDefaultRepoDesigns(root, spec);
	loadDesignFolder(root, 'designs/pages', spec);
	loadDesignFolder(root, 'designs/components', spec);
	return spec;
}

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

/** Loads all relevant prototype and design sheet factory declarations for a workspace. */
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
	const contractsFull = join(root, HUB_CONTRACTS_PATH);
	if (existsSync(contractsFull) && !options.prototypePath && !options.designPaths?.length) {
		const raw = safeJson(contractsFull);
		if (isRecord(raw)) {
			const parsed = parseHubContractsJson(raw, HUB_CONTRACTS_PATH);
			spec.standaloneFactories.push(...parsed.standaloneFactories);
			appendParsed(spec, HUB_CONTRACTS_PATH, parsed.pages);
		}
	}
	loadDesignFolder(root, 'designs/pages', spec);
	loadDesignFolder(root, 'designs/components', spec);
	return spec;
}

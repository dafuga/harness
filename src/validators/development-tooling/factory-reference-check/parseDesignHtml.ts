// @harness-uid u_srmhlkz2lx
import type {
	DeclaredComponentInfo,
	DeclaredFactoryRef,
	PageDesignDeclaration
} from '../FactoryReferenceCheckValidator.types';
import { parseFactoryEntry, parseGroupedFactoryMap } from './parseFactoryGroups';
import { extractFactoryNames, isRecord, normalizePageKey, toStringList } from './parseMarkers';

export { parseGroupedFactoryMap } from './parseFactoryGroups';

const JSON_SCRIPT_RE = /<script\b[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
const DATA_PART_RE = /\bdata-part=["']([^"']+)["']/gi;
const DATA_M_RE = /\bdata-m=["']([^"']+)["']/gi;
const TAG_STRIP_RE = /<[^>]+>/g;
const FACTORIES_USED_RE = /factories\s+used\b([\s\S]{0,4000})/i;
const PAGE_BLOCK_RE =
	/<(?:section|article|div)\b[^>]*\bdata-page=["']([^"']+)["'][^>]*>([\s\S]*?)(?=<(?:section|article|div)\b[^>]*\bdata-page=|$)/gi;
const COMP_BLOCK_RE =
	/<(?:section|article|div)\b[^>]*\bdata-part=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:section|article|div)>/gi;
const GROUP_WORD_RE = /\b(shared|client|server|cloudflare|web|ios|android|desktop)\b/i;

function collectDataParts(html: string): string[] {
	const parts = new Set<string>();
	for (const match of html.matchAll(DATA_PART_RE)) parts.add(match[1].trim());
	for (const match of html.matchAll(DATA_M_RE)) {
		for (const token of match[1].split(/\s+/)) {
			if (token.trim()) parts.add(token.trim());
		}
	}
	return [...parts];
}

function parseFactoriesUsedText(html: string, source: string, page?: string): DeclaredFactoryRef[] {
	const block = html.match(FACTORIES_USED_RE);
	if (!block) return [];
	const lines = block[1]
		.replace(/<\/(?:li|p|tr|div|h[1-6]|dt|dd)>/gi, '\n')
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(TAG_STRIP_RE, ' ')
		.split('\n')
		.map((l) => l.trim())
		.filter(Boolean);
	let currentGroup = 'shared';
	const refs: DeclaredFactoryRef[] = [];
	for (const line of lines) {
		const names = extractFactoryNames(line);
		if (!names.length && GROUP_WORD_RE.test(line)) {
			currentGroup = line;
			continue;
		}
		if (!names.length) continue;
		const colonIdx = line.indexOf(':');
		const lineGroup =
			colonIdx > 0 && GROUP_WORD_RE.test(line.slice(0, colonIdx))
				? line.slice(0, colonIdx)
				: currentGroup;
		refs.push(...parseFactoryEntry(line, lineGroup, { source, page }));
	}
	return refs;
}

function parseComponentsFromHtml(html: string): DeclaredComponentInfo[] {
	const found: DeclaredComponentInfo[] = [];
	for (const match of html.matchAll(COMP_BLOCK_RE)) {
		const name = match[1].trim();
		if (/Page$/.test(name)) continue;
		const propsMatch = match[0].match(/\bdata-props=["']([^"']+)["']/i);
		const props = propsMatch
			? propsMatch[1]
					.split(',')
					.map((p) => p.trim())
					.filter(Boolean)
			: [];
		const bodyText = match[2].replace(TAG_STRIP_RE, ' ');
		found.push({
			name,
			props,
			factoryRefs: extractFactoryNames(bodyText),
			dataParts: collectDataParts(match[2])
		});
	}
	return found;
}

function parseJsonPage(
	key: string,
	value: Record<string, unknown>,
	source: string
): PageDesignDeclaration {
	const page = normalizePageKey(key);
	const groupMap = value.factoriesUsed ?? value['Factories used'] ?? value.factories;
	const factories = parseGroupedFactoryMap(groupMap, { source, page });
	const components = Array.isArray(value.components)
		? value.components.filter(isRecord).map((comp) => ({
				name: String(comp.name ?? ''),
				props: toStringList(comp.props),
				factoryRefs: extractFactoryNames(
					[...toStringList(comp.factories), ...toStringList(comp.factoryRefs)].join(' ')
				),
				dataParts: toStringList(comp.dataParts)
			}))
		: [];
	return { page, source, factories, components, dataParts: toStringList(value.dataParts) };
}

function parseJsonScriptPayload(
	payload: unknown,
	source: string,
	pages: PageDesignDeclaration[],
	componentProps: Map<string, string[]>
): void {
	if (!isRecord(payload)) return;
	if (isRecord(payload.pages)) {
		for (const [key, value] of Object.entries(payload.pages)) {
			if (isRecord(value)) pages.push(parseJsonPage(key, value, source));
		}
	}
	if (isRecord(payload.components)) {
		for (const [name, value] of Object.entries(payload.components)) {
			if (isRecord(value)) componentProps.set(name, toStringList(value.props));
		}
	}
}

/** Parses prototype HTML for grouped Factories used metadata, planned markers, props, and data-part labels. */
export function parsePrototypeHtml(
	html: string,
	source: string
): {
	pages: PageDesignDeclaration[];
	componentProps: Map<string, string[]>;
} {
	const pages: PageDesignDeclaration[] = [];
	const componentProps = new Map<string, string[]>();
	for (const script of html.matchAll(JSON_SCRIPT_RE)) {
		try {
			parseJsonScriptPayload(JSON.parse(script[1]), source, pages, componentProps);
		} catch {
			continue;
		}
	}
	for (const block of html.matchAll(PAGE_BLOCK_RE)) {
		const page = normalizePageKey(block[1]);
		const factories = parseFactoriesUsedText(block[2], source, page);
		const components = parseComponentsFromHtml(block[2]);
		if (factories.length || components.length) {
			pages.push({ page, source, factories, components, dataParts: collectDataParts(block[2]) });
		}
	}
	if (!pages.length) {
		const factories = parseFactoriesUsedText(html, source);
		const components = parseComponentsFromHtml(html);
		if (factories.length || components.length) {
			pages.push({
				page: 'prototype',
				source,
				factories,
				components,
				dataParts: collectDataParts(html)
			});
		}
	}
	return { pages, componentProps };
}

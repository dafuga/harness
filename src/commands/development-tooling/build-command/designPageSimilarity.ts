// @harness-uid u_kw7hf3onif
import type { DiscoveredPageEntry, PageSummary } from './designPageInventory.types';

const stopWords = new Set([
	'a',
	'an',
	'and',
	'are',
	'as',
	'at',
	'be',
	'by',
	'desktop',
	'dialog',
	'for',
	'from',
	'harness',
	'hub',
	'in',
	'is',
	'it',
	'mobile',
	'new',
	'of',
	'on',
	'or',
	'page',
	'phone',
	'screen',
	'tablet',
	'that',
	'the',
	'this',
	'to',
	'vault',
	'with',
	'your'
]);

const genericButtons = new Set(['cancel', 'close', 'done', 'ok']);

/** Split PascalCase, camelCase, kebab-case, and prose into normalized lowercase words. */
export function splitWords(text: string): string[] {
	return (
		text
			.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
			.toLowerCase()
			.match(/[a-z0-9]+/g) ?? []
	);
}

/** Reject "pairing" naming or manual pairing instructions unless explicitly negated. */
export function hasPairingNaming(name: string, extraText?: string): boolean {
	if (splitWords(name).includes('pairing')) return true;
	if (!extraText) return false;
	const cleaned = extraText
		.replace(/\b(?:no|never|without|not)\s+(?:manual\s+)?(?:qr\s+)?pairing(?:\s+code)?\b/gi, '')
		.replace(/\bnever\s+(?:type|enter|pair)\b[^.?!]*/gi, '');
	return (
		/\bpairing\b/i.test(cleaned) ||
		/\bpair\s+(?:a|the|this|your|with|via|by|using)\s+(?:[a-z0-9-]+\s+){0,2}(?:computer|device|phone|mac|iphone|vault|face\s*id|qr)\b/i.test(
			cleaned
		)
	);
}

const deviceTrustPatterns = [
	/\b(?:connect|trust|enrol|enroll)\b.*\b(?:device|computer)\b/,
	/\bpair(?:ing)?\b.*\b(?:computer|device|phone|vault)\b/,
	/\b(?:phone|vault)\s+pairing\b/,
	/\bapprove\b.*\b(?:this\s+)?(?:device|phone|computer)\b/,
	/\bwaiting\s+for\s+approval\b.*\b(?:macbook|computer|device|phone)\b/
];

/** Map page metadata onto a single canonical user-flow key when recognized. */
export function inferUserFlow(
	entry: Pick<DiscoveredPageEntry, 'page' | 'flow' | 'purpose' | 'keyElements'>
): string | undefined {
	if (entry.flow) return entry.flow;
	const text = [splitWords(entry.page).join(' '), entry.purpose, ...entry.keyElements]
		.join(' ')
		.toLowerCase();
	if (deviceTrustPatterns.some((pattern) => pattern.test(text))) return 'trust-new-device';
	if (/\bnumber[\s-]*match\b/.test(text) && /\bface\s*id\b/.test(text)) return 'trust-new-device';
	return undefined;
}

function stripHtmlTags(raw: string): string {
	return raw
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

function mainContentHtml(html: string): string {
	const withoutStyle = html.replace(/<style[\s\S]*?<\/style>/gi, ' ');
	const dialogAt = withoutStyle.search(/<(?:section|div)\b[^>]*\brole="dialog"/i);
	if (dialogAt !== -1) return withoutStyle.slice(dialogAt);
	const mainMatch = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(withoutStyle);
	if (mainMatch) return mainMatch[1];
	return withoutStyle
		.replace(/<aside\b[\s\S]*?<\/aside>/gi, ' ')
		.replace(/<nav\b[\s\S]*?<\/nav>/gi, ' ');
}

function collectMatches(html: string, pattern: RegExp): string[] {
	const items: string[] = [];
	for (const match of html.matchAll(pattern)) {
		const text = stripHtmlTags(match[1] ?? '');
		if (text) items.push(text);
	}
	return items;
}

/** Extract purpose and key UI elements from an artboard HTML file, ignoring shared shell nav. */
export function extractPageSummary(page: string, canvasTitle: string, html: string): PageSummary {
	const titleTag = stripHtmlTags(/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '');
	const content = mainContentHtml(html);
	const headings = collectMatches(content, /<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi);
	const buttons = collectMatches(content, /<button\b[^>]*>([\s\S]*?)<\/button>/gi);
	const labels = collectMatches(content, /<(?:label|dt)\b[^>]*>([\s\S]*?)<\/(?:label|dt)>/gi);
	const status = collectMatches(
		content,
		/<p\b[^>]*class="[^"]*(?:status|sentence|allow)[^"]*"[^>]*>([\s\S]*?)<\/p>/gi
	);
	const purpose = [titleTag.replace(/:\s*(?:desktop|tablet|phone)$/i, ''), headings[0], status[0]]
		.filter(Boolean)
		.join(' — ');
	const keyElements = [...new Set([...headings, ...buttons, ...labels, ...status])];
	return {
		purpose: purpose || canvasTitle || page,
		keyElements: keyElements.length ? keyElements : [page]
	};
}

/** Prefer non-pairing canonical pages over dialogs or secondary aliases when deduplicating a flow. */
export function canonicalRank(entry: DiscoveredPageEntry): number {
	let score = 0;
	if (hasPairingNaming(entry.page, entry.purpose)) score += 100;
	if (/Dialog$/i.test(entry.page)) score += 10;
	if (!/^Hub/i.test(entry.page)) score += 5;
	return score;
}

function tokenSet(values: string[], ignore: Set<string>): Set<string> {
	const tokens = new Set<string>();
	for (const value of values) {
		for (const word of splitWords(value)) {
			if (word.length > 1 && !ignore.has(word)) tokens.add(word);
		}
	}
	return tokens;
}

function jaccard(a: Set<string>, b: Set<string>): number {
	if (!a.size || !b.size) return 0;
	let overlap = 0;
	for (const token of a) if (b.has(token)) overlap++;
	return overlap / (a.size + b.size - overlap);
}

/** Detect two entries sharing the same user flow or near-identical purpose and key elements. */
export function findDuplicateReason(
	kept: DiscoveredPageEntry,
	candidate: DiscoveredPageEntry
): string | undefined {
	const keptFlow = inferUserFlow(kept);
	const candFlow = inferUserFlow(candidate);
	if (keptFlow && candFlow && keptFlow === candFlow) {
		return `Duplicate of ${kept.page} for user flow "${keptFlow}" (one page per user flow).`;
	}
	const purposeA = tokenSet([kept.purpose], stopWords);
	const purposeB = tokenSet([candidate.purpose], stopWords);
	const elemA = tokenSet(kept.keyElements, new Set([...stopWords, ...genericButtons]));
	const elemB = tokenSet(candidate.keyElements, new Set([...stopWords, ...genericButtons]));
	if (purposeA.size < 2 || purposeB.size < 2 || elemA.size < 2 || elemB.size < 2) return undefined;
	if (jaccard(purposeA, purposeB) >= 0.55 && jaccard(elemA, elemB) >= 0.5) {
		return `Near-duplicate of ${kept.page} (same purpose and same key elements).`;
	}
	return undefined;
}

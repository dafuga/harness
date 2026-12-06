// @harness-uid u_kw7hf3onif
import type { Elements } from './designCropCandidates.types';

const placeholderPattern = /\{([a-zA-Z][a-zA-Z0-9 _-]{0,40})\}/g;
const htmlSegmentPattern = /(<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>|<[^>]+>)/gi;
const visibleAttrPattern = /\b(aria-label|title|placeholder|alt)=(["'])([\s\S]*?)\2/gi;
const numericSuffixPattern = /^(?:%|\s+(?:GB|MB|TB|ms|sec|s)\b)/i;

const sampleValues: Record<string, readonly string[]> = {
	'computer name': ['Laptop', 'Studio Mac', 'Build Server'],
	status: ['Overloaded', 'Fine'],
	reason: ['High CPU', 'Low free memory', 'Disk almost full'],
	cpu: ['84'],
	'cpu target': ['75'],
	ram: ['89'],
	'ram target': ['80'],
	'pressure message': ['Pause heavy builds until memory drops below 80%.'],
	total: ['32'],
	load: ['6.4'],
	cores: ['8 cores'],
	'session title': ['Review hub layout', 'Sync build queue'],
	origin: ['Chief of Staff', 'Tracker'],
	count: ['2'],
	'decision kind': ['deployment'],
	'option label': ['Deploy to staging'],
	'option effect': ['Publishes the tested build to staging for verification.']
};

function sampleFreeValue(after: string): string {
	if (/^\s*estimated\s+free\s+cores/i.test(after)) return '2';
	if (/^\s*GB\s+free\s+of/i.test(after)) return '4.2';
	if (/^\s*GB\s+free/i.test(after)) return '48';
	return '4.2';
}

function nextSample(key: string, after: string, counts: Map<string, number>): string {
	const normalized = key.trim().toLowerCase().replace(/\s+/g, ' ');
	if (normalized === 'free') return sampleFreeValue(after);
	const list = sampleValues[normalized];
	if (list) {
		const index = counts.get(normalized) ?? 0;
		counts.set(normalized, index + 1);
		return list[index % list.length];
	}
	if (numericSuffixPattern.test(after)) return '42';
	return `Sample ${normalized}`;
}

function replaceInText(text: string, counts: Map<string, number>): string {
	return text.replace(placeholderPattern, (match, token: string, offset: number) =>
		nextSample(token, text.slice(offset + match.length), counts)
	);
}

function replaceInTag(tag: string, counts: Map<string, number>): string {
	if (/^<(?:style|script)\b/i.test(tag)) return tag;
	return tag.replace(
		visibleAttrPattern,
		(_, attr: string, quote: string, val: string) =>
			`${attr}=${quote}${replaceInText(val, counts)}${quote}`
	);
}

/** Pure: replaces template `{word}` placeholders in visible HTML text and label attributes with sample data. */
export function fillArtboardPlaceholders(html: string): string {
	const counts = new Map<string, number>();
	return html
		.split(htmlSegmentPattern)
		.map((segment, index) =>
			index % 2 === 1 ? replaceInTag(segment, counts) : replaceInText(segment, counts)
		)
		.join('');
}

/** Pure: collects distinct `{word}` template placeholders present in plain text. */
export function findPlaceholderTokens(text: string): string[] {
	const found = new Set<string>();
	for (const match of text.matchAll(placeholderPattern)) {
		found.add(match[0]);
	}
	return [...found];
}

function visibleHtmlText(html: string): string {
	const bodyMatch = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(html);
	const body = bodyMatch ? bodyMatch[1] : html;
	return body
		.split(htmlSegmentPattern)
		.filter((_, index) => index % 2 === 0)
		.join(' ');
}

/** Pure: self-check fault when rendered artboard elements or body HTML still contain `{word}` placeholders. */
export function placeholderTextFault(elements: Elements, html?: string): string | undefined {
	const found = new Set<string>();
	for (const el of elements) {
		const raw = `${el.text} ${el.label} ${el.placeholder ?? ''}`;
		for (const token of findPlaceholderTokens(raw)) found.add(token);
	}
	if (html) {
		for (const token of findPlaceholderTokens(visibleHtmlText(html))) found.add(token);
	}
	if (!found.size) return undefined;
	const preview = [...found].slice(0, 6).join(', ');
	return `Artboard or crops contain unreplaced template placeholder text (${preview}): render designs with sample data instead of {placeholder} tokens.`;
}

// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { plainText } from './designContentInventory';
import type { ContentItem } from './designContentInventory.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** A template slot as source writes it: {name}, ${name}, {{name}}, [name] or <name>. */
const slot = /\$?\{[^{}\n]{1,80}\}+|\[[A-Za-z][^[\]\n]{0,80}\]|<[A-Za-z][^<>\n]{0,80}>/g;
/** Fixture-prefixed names such as synthetic-sync, example-project or test-repo. */
const fixturePrefix =
	/\b(?:synthetic|fixture|mock|dummy|sample|example|test)[-_][A-Za-z0-9][A-Za-z0-9_-]*\b/gi;
/** Placeholder person or entity names such as "Ada Example" or "Test User". */
const fixtureName =
	/\b(?:[A-Z][a-z]+\s+Example|Example\s+(?:User|Project|Page|App|Item|Task|Org|Account)|(?:Test|Mock|Dummy|Synthetic|Sample|Fixture)\s+(?:User|Project|Repo|Account|Org|Computer|Agent|Item))\b/g;
/** Generic Alpha/Beta placeholder names, excluding bracketed [Beta] and lowercase "beta". */
const alphaBetaName =
	/(?<![[{<])\b(?:Alpha|(?:Project|Team|Workspace|App|Repo|Service|Item|Task|Org|Account)\s+Beta|Beta\s+(?:activity|button|project|app|workspace|repo|service|item|task))\b(?![\]}>])/g;
const pairedBeta = /(?<![[{<])\bBeta\b(?![\]}>])/g;
/** Standalone filler commit hashes or repeated hex tokens, excluding #hex colours. */
const fillerHash =
	/(?<![#A-Za-z0-9_-])(?:([a-f0-9])\1{5,39}|deadbeef|cafebabe|abcdef(?:0123)?|1234567(?:890)?|0123456(?:789)?)(?![A-Za-z0-9_-])/gi;
/** Concrete date/time or relative timestamps that should vary across separate items. */
const timestampPattern =
	/\b(?:\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:,?\s+\d{4})?,?\s+\d{1,2}:\d{2}(?:\s*[AP]M)?|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:,?\s+\d{4})?,?\s+\d{1,2}:\d{2}(?:\s*[AP]M)?|\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?Z?|\d+\s*(?:min|mins|hr|hrs|h|m|d|days?)\s+ago)\b/gi;
/** Identical timestamps repeated this many times indicate copied fixture data. */
const minRepeatedTimestamps = 3;
/** The attributes whose text a person reads or hears. */
const spoken = /\s(?:aria-label|title|alt|placeholder|value)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
/** At most this many are named in a failure, so the next try reads all of them. */
const named = 12;

const quoted = (texts: string[]) =>
	texts
		.slice(0, named)
		.map((text) => '"' + text + '"')
		.join('; ');

/** The template slots a text holds in place of values, each once. @pure */
export function placeholders(text: string): string[] {
	return [...new Set(text.match(slot) ?? [])];
}

/** Identical timestamps appearing 3 or more times in one screen, formatted as "<ts> (xN)". */
function repeatedTimestamps(text: string): string[] {
	const counts = new Map<string, { label: string; count: number }>();
	for (const found of text.match(timestampPattern) ?? []) {
		const label = found.trim().replace(/\s+/g, ' ');
		const key = label.toLowerCase();
		const entry = counts.get(key) ?? { label, count: 0 };
		entry.count += 1;
		counts.set(key, entry);
	}
	return [...counts.values()]
		.filter((entry) => entry.count >= minRepeatedTimestamps)
		.map((entry) => entry.label + ' (x' + entry.count + ')');
}

/** Generic Alpha/Beta placeholder names; lone Beta also counts when Alpha appears on the same screen. */
function alphaBetaHits(text: string): string[] {
	const hits = [...(text.match(alphaBetaName) ?? [])];
	if (hits.some((hit) => /\bAlpha\b/.test(hit))) hits.push(...(text.match(pairedBeta) ?? []));
	return hits;
}

/** Obvious test or fixture content found in a screen's text, each once. @pure */
export function fixtureContent(text: string): string[] {
	return [
		...new Set([
			...(text.match(fixturePrefix) ?? []),
			...(text.match(fixtureName) ?? []),
			...alphaBetaHits(text),
			...(text.match(fillerHash) ?? []),
			...repeatedTimestamps(text)
		])
	];
}

/** Refuse a content inventory carrying synthetic/example/test names, repeated timestamps or filler hashes. */
export function checkNoFixtureItems(items: ContentItem[]): void {
	const hits = fixtureContent(items.map((item) => item.text).join('\n'));
	if (hits.length === 0) return;
	throw new ExpectedCliError(
		'content inventory holds fixture content: ' +
			quoted(hits) +
			': replace synthetic/example/test prefixes, placeholder names, identical repeated timestamps and filler hashes with varied, realistic values.'
	);
}

/** Refuse an inventory read from source alone that lists template slots or fixture content instead of values. */
export function checkExamples(items: ContentItem[]): void {
	const held = items.filter((item) => placeholders(item.text).length > 0);
	if (held.length > 0)
		throw new ExpectedCliError(
			held.length +
				(' of ' + items.length + ' content items hold a placeholder: ') +
				quoted(held.map((item) => item.text)) +
				': write each with the realistic example value a person would see, without braces or brackets.'
		);
	checkNoFixtureItems(items);
}

/** What a person reads in an artboard's markup: its text and spoken attributes, no style or script. @pure */
export function readableText(html: string): string {
	const labels = [...html.matchAll(spoken)].map((found) => found[1] ?? found[2] ?? '');
	const text = html
		.replace(/<!--[\s\S]*?-->/g, ' ')
		.replace(/<(style|script|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
		.replace(/<[^>]*>/g, ' ');
	// A slot in angle brackets is written with entities in markup; a person reads the brackets.
	return [text, ...labels].join('\n').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>');
}

/** Refuse a drawing that shows a template slot outside the inventory or obvious fixture content. */
export function checkNoPlaceholders(layout: ReferenceLayout, html: string, texts: string[]): void {
	const text = readableText(html);
	const listed = texts.map(plainText);
	const shown = placeholders(text).filter(
		(found) => !listed.some((item) => item.includes(plainText(found)))
	);
	if (shown.length > 0)
		throw new ExpectedCliError(
			layout +
				' artboard: the drawing shows ' +
				shown.length +
				' placeholder' +
				(shown.length === 1 ? ': ' : 's: ') +
				quoted(shown) +
				'. Show only the texts of the content inventory, each as written; no text in braces, square brackets or angle brackets.'
		);
	const fixtures = fixtureContent(text);
	if (fixtures.length > 0)
		throw new ExpectedCliError(
			layout +
				' artboard: the drawing shows fixture content: ' +
				quoted(fixtures) +
				'. Replace synthetic/example/test prefixes, placeholder names, identical repeated timestamps and filler hashes with varied, realistic values.'
		);
}

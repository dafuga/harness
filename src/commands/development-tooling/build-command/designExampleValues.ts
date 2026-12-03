// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { plainText } from './designContentInventory';
import type { ContentItem } from './designContentInventory.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';

/** A template slot as source writes it: {name}, ${name}, {{name}}, [name] or <name>. */
const slot = /\$?\{[^{}\n]{1,80}\}+|\[[A-Za-z][^[\]\n]{0,80}\]|<[A-Za-z][^<>\n]{0,80}>/g;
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

/** Refuse an inventory read from source alone that lists template slots instead of values. */
export function checkExamples(items: ContentItem[]): void {
	const held = items.filter((item) => placeholders(item.text).length > 0);
	if (held.length === 0) return;
	throw new ExpectedCliError(
		held.length +
			(' of ' + items.length + ' content items hold a placeholder: ') +
			quoted(held.map((item) => item.text)) +
			': write each with the realistic example value a person would see, without braces or brackets.'
	);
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

/** Refuse a drawing that shows a template slot the inventory does not hold as a text of the screen. */
export function checkNoPlaceholders(layout: ReferenceLayout, html: string, texts: string[]): void {
	const listed = texts.map(plainText);
	const shown = placeholders(readableText(html)).filter(
		(found) => !listed.some((text) => text.includes(plainText(found)))
	);
	if (shown.length === 0) return;
	throw new ExpectedCliError(
		layout +
			' artboard: the drawing shows ' +
			shown.length +
			' placeholder' +
			(shown.length === 1 ? ': ' : 's: ') +
			quoted(shown) +
			'. Show only the texts of the content inventory, each as written; no text in braces, square brackets or angle brackets.'
	);
}

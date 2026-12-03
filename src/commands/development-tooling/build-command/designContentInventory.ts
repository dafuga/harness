// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { artboardRules, pictureOrder } from './designReferenceArtboards';
import type { ReferencePicture } from './designReferenceArtboards.types';
import type { ContentItem, StyleRequest } from './designContentInventory.types';
import { tokenRule } from './designTokenColours';
import type { ContentFile } from './designStyleInputs.types';

/** The page a dialog, drawer or sheet sits over: its name, its saved design if it has one, its texts. */
export const pageBehindReport = z.object({
	page: z.string().trim().min(1).max(80),
	saved: z.string().trim().max(120).nullish(),
	items: z.array(z.string().trim().min(1).max(120)).max(12).default([])
});
export const contentInventory = z.object({
	purpose: z.string().trim().min(1).max(600),
	over: pageBehindReport.nullish(),
	items: z
		.array(
			z.object({
				kind: z.enum(['heading', 'text', 'action', 'field', 'option', 'status', 'data']),
				text: z.string().trim().min(1).max(300),
				group: z.string().trim().max(80).optional(),
				note: z.string().trim().max(240).optional()
			})
		)
		.min(1)
		.max(150)
});
/** The declared artboard height a styled drawing may choose. */
export const styledHeights = { least: 600, most: 2400 };

/** What the reader of a screen known from source alone is told about texts filled from data. */
const exampleRule =
	'No picture of the screen is given. Where the source fills a text from data (a name in braces, a template expression, a loop over records), write one realistic example value a person would see there: a real-looking name, title, number, date or status, the same value wherever the same data shows. Never write a placeholder: no text in braces, square brackets or angle brackets stands in for a value.';

/** What every inventory reader is told when an old screenshot or source contains test fixtures. */
const fixtureRule =
	'Replace any obvious test fixture content from the screenshot or source — names with prefixes like synthetic-, fixture-, mock-, sample-, dummy-, test- or example-, placeholder person or project names like "Ada Example", "Test User", "Alpha" or "Beta" (when used as generic placeholder names), identical timestamps repeated across separate cards or rows (e.g. every item showing "20 Nov, 10:00"), and filler hashes like "aaaaaa", "000000" or "abcdef" — with varied, realistic human-readable names, varied timestamps and realistic short hashes (such as 8f3c21a).';

/** Layout rules from Daniel's design-patterns skill that apply to every styled drawing. */
const designPatternRules = (layout: StyleRequest['layout'], dialog: boolean) =>
	paragraphs([
		layout === 'desktop' &&
			!dialog &&
			'For a desktop page, carry the approved app navigation (such as the sidebar nav and its entries) shown in the style picture, never an empty strip or none.',
		'A list card is a compact summary: show options as one-line chips or buttons with at most a small Recommended badge. Never put multi-line option descriptions, forms, inputs, text areas, selectors, confirmation steps or an "Other... write your own answer" field inside list cards; descriptions, Other and confirm open in a detail view (a desktop side panel or phone sheet).',
		layout === 'desktop'
			? 'Where a card offers choices on desktop, lay them out side by side in a compact 2 to 4 column grid, never one full-width row per option.'
			: 'On the phone use one column, stack card options vertically and keep touch targets of at least 44px; a dialog or drawer becomes a sheet.',
		'Draw every explicit HTTP or HTTPS URL as a link, never as bare text or "#". Never draw warning or notice banners about placeholders, examples or missing source.'
	]);

const paragraphs = (lines: (string | false | undefined)[]) => lines.filter(Boolean).join('\n\n');

const overDialogRule = (target: string, saved: string[]) =>
	'When ' +
	target +
	' is a dialog, drawer or sheet shown over a page, report that page apart as "over": {"page": its name as shown, "items": up to 12 of its headings and main texts in reading order, copied exactly' +
	(saved.length
		? ', "saved": the one of these pages with an approved design that it is, if it is one: ' +
			saved.join(', ')
		: '') +
	'}. Leave "over" out when it is a page of its own.';

/** The inventory request: the old screen is read for what it holds, never for how it looks. */
export function inventoryPrompt(
	target: string,
	content: ContentFile[],
	goal?: string,
	saved: string[] = []
): string {
	const pictures = content.flatMap((file) => (file.picture ? [file.picture] : []));
	const sources = content.filter((file) => file.text !== undefined);
	return paragraphs([
		'List what ' +
			target +
			' holds, as a content inventory for a designer who will never see these files.',
		pictures.length > 0 &&
			'The attached pictures show the screen as it is today, in this order: ' +
				pictureOrder(pictures) +
				'.',
		sources.length > 0 && 'Its source as it is today follows at the end.',
		'The look of the screen is being replaced. Report no colour, font, size, spacing or position: only what a person reads and uses.',
		goal && 'What the person asking wants of the screen: ' + goal,
		'Give its purpose in one or two sentences. Then list everything on it in reading order: headings, texts, actions (buttons and links), fields by their labels, options, statuses and data values (for a chart: its title, its axis labels and each value it names). Copy each text exactly as it is shown; for a control without text give its accessible name. Name the section an item sits in as its group. Where the text alone does not say what to draw, add a short note: a progress bar and how full it is, a chart with its kind and each value, a switch and its state.',
		"One item holds one text, exactly as shown. Never join two texts in one item: a name and the value beside it are two items. A description (the kind of chart, how full a bar is) goes only in the note; a chart's title, each axis label and each value it names are items of their own.",
		'From source, list the screen in its usual filled state, with the values a person would see; leave out loading, empty and error variants and anything never shown.',
		pictures.length === 0 && exampleRule,
		fixtureRule,
		'List only what belongs to ' +
			target +
			': leave out the app navigation and, for a dialog, drawer or sheet, the page dimmed behind it.',
		overDialogRule(target, saved),
		'Return {"purpose","over","items":[{"kind","text","group","note"}]}.',
		...sources.map((file) => '--- ' + file.path + ' ---\n' + file.text)
	]);
}

/** The drawing request: the pictures give the look only, the inventory gives the content only. */
export async function stylePrompt(
	root: string,
	target: string,
	pictures: ReferencePicture[],
	asked: StyleRequest
): Promise<string> {
	const { layout, width, inventory, fills, tokens } = asked;
	const item = ({ kind, text, group, note }: ContentItem, i: number) =>
		[i + 1 + '. [' + kind + '] ' + text, note && '— ' + note, group && '(in: ' + group + ')']
			.filter(Boolean)
			.join(' ');
	return paragraphs([
		'Draw the ' + layout + ' layout of ' + target + ' as one design artboard ' + width + 'px wide.',
		'The attached pictures are approved designs of other screens of the same app, in this order: ' +
			pictureOrder(pictures) +
			'. They set the look only: colours, type, spacing, cards, chips, rows, buttons, the app frame and navigation around a page, and how a dialog, drawer or sheet sits over a page. Do not copy their page headings, body texts, data or sections.',
		'What the screen holds comes only from the content inventory below, taken from the screen as it is today. Its old look is not shown and not wanted: do not guess it. Show every item with its text exactly as written, as often as it is listed, keep the items of a group together, and add no other content. A control drawn as an icon keeps its text as an aria-label.',
		'Purpose of the screen: ' + inventory.purpose,
		'Content inventory:\n' + inventory.items.map(item).join('\n'),
		designPatternRules(layout, Boolean(inventory.over)),
		'Choose the artboard height that holds everything without scrolling, from ' +
			(styledHeights.least + ' to ' + styledHeights.most) +
			'px, and write it in place of HEIGHT. Nothing may be wider than ' +
			width +
			'px or need horizontal scrolling.',
		fills.length > 0 &&
			'Measured on the style pictures, their largest flat colours by share of area: ' +
				fills.join('; ') +
				'. Use these colours for the same surfaces; every large surface takes one of them.',
		...(await artboardRules(root, layout, width + 'xHEIGHT', tokens && tokenRule(tokens))),
		!tokens &&
			'Write colour values only in those :root token rules: the other layout is given the same tokens.'
	]);
}

/** Text as it is compared: case, spacing and typographic quotes or dots do not count. @pure */
export function plainText(text: string): string {
	return text
		.normalize('NFKC')
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/…/g, '...')
		.replace(/\s+/g, ' ')
		.trim()
		.toLowerCase();
}

/** The distinct texts of an inventory, in their first order: what a drawing must show. @pure */
export function itemTexts(items: ContentItem[]): string[] {
	const seen = new Set<string>();
	return items
		.map((item) => item.text)
		.filter((text) => !seen.has(plainText(text)) && seen.add(plainText(text)));
}

/** Where an inventory joined two shown texts into one item: a spaced em or en dash. */
const joint = /\s+[—–]\s+/;

/**
 * The texts a drawing does not show anywhere in its text or its labels. A text joined with a
 * spaced dash is also shown when each of its parts is, apart.
 * @pure
 */
export function missingTexts(shown: string, texts: string[]): string[] {
	const have = plainText(shown);
	const has = (text: string) => have.includes(plainText(text));
	const apart = (text: string) => {
		const parts = text.split(joint);
		return parts.length > 1 && parts.every((part) => plainText(part) !== '' && has(part));
	};
	return texts.filter((text) => !has(text) && !apart(text));
}

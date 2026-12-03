// @harness-uid u_kw7hf3onif
import type { ReviewAsked, ReviewItem } from './designDrawingReview.types';

/** What a reviewing model answers for every drawing, by fixed id; some apply to one layout only. */
export const reviewChecklist: readonly ReviewItem[] = [
	{
		id: 'no-banner',
		rule: 'No warning, notice or info banner about examples, placeholders, mock data, missing data, missing source or what the drawing was made from. A notice that belongs to the product itself is fine.'
	},
	{
		id: 'no-placeholder',
		rule: 'No placeholder text: nothing in {braces}, [square brackets] or <angle brackets> standing in for a value, no lorem ipsum, no "Example ...", "Title here", "Question text" or "(for example, ...)" label. Every text reads as the real content a person would see.'
	},
	{
		id: 'no-fixture-content',
		rule: 'No obvious test or fixture content: no synthetic-, fixture-, mock-, sample-, dummy-, test- or example- prefixed names (like "synthetic-sync" or "test-repo"), no placeholder person or generic project names (like "Ada Example", "Test User", "Alpha", "Beta" or "Project Beta"; lowercase release terms like "Birch beta" are fine), no identical timestamp repeated across separate cards or rows (like every item showing "20 Nov, 10:00"), and no filler commit hashes or IDs (like "aaaaaa", "000000" or "abcdef").'
	},
	{
		id: 'no-clipping',
		rule: 'No text or control is cut off by its box or by the edge of the artboard.'
	},
	{
		id: 'no-overlap',
		rule: 'No text, control or card lies over another so that either is hard to read or use.'
	},
	{
		id: 'no-empty-region',
		rule: 'No blank sidebar, card, panel or column, and no large empty area inside a container that should hold content. Free space below the end of a short page is fine.'
	},
	{
		id: 'list-cards-compact',
		rule: 'A card in a list is a compact summary: no form, input, text area or "Other... write your own" field inside it, and no option with a description under it. Its options are one-line chips or buttons, with at most a small Recommended badge.'
	},
	{
		id: 'options-grid',
		rule: 'Where a card offers choices, they sit side by side in a compact grid or row of 2 to 4 columns. Fail when each option takes a full-width row of its own, stacked one under another.'
	},
	{
		id: 'real-links',
		rule: 'Every URL shown is drawn as a link, not as bare text and not as a dead "#" placeholder. Pass when no URL is shown.'
	},
	{
		id: 'navigation-present',
		rule: 'The second picture is an approved design of this app. When it shows an app navigation (a sidebar, top bar or tab bar), the artboard shows that navigation too, with its entries. Pass when the second picture shows none.'
	},
	{
		id: 'matches-desktop',
		rule: 'The second picture is the accepted desktop drawing of this screen. The phone artboard holds the same content, the same order of actions and the same colour roles (which button is primary, which chip is a warning). A different arrangement for a narrow screen is fine.'
	}
];

/** The checklist items that apply to one drawing; the rest are left out of its review. @pure */
export function reviewItems(asked: Omit<ReviewAsked, 'picture' | 'text'>): ReviewItem[] {
	const { layout } = asked;
	return reviewChecklist.filter(({ id }) => {
		if (id === 'navigation-present')
			return layout === 'desktop' && !asked.dialog && Boolean(asked.style);
		if (id === 'matches-desktop') return layout === 'phone' && Boolean(asked.desktop);
		return id !== 'options-grid' || layout === 'desktop';
	});
}

/** The most of an artboard's text a review is sent; a longer text is cut and said to be. */
const shownText = 6000;

const secondPictureNote = (has: (id: ReviewItem['id']) => boolean) => {
	if (has('matches-desktop'))
		return ' The second picture is the accepted desktop drawing of the same screen.';
	if (has('navigation-present'))
		return ' The second picture is an approved design of the same app, given for its navigation only.';
	return '';
};

/** The review request: the picture, what stands beside it, the checklist and the visible text. @pure */
export function reviewPrompt(asked: ReviewAsked, items: ReviewItem[]): string {
	const { layout, target } = asked;
	const has = (id: ReviewItem['id']) => items.some((item) => item.id === id);
	const text = asked.text.replace(/\n{3,}/g, '\n\n').trim();
	return [
		'Review the rendered ' + layout + ' artboard of ' + target + ' before a person sees it.',
		'The first attached picture is the artboard as drawn.' + secondPictureNote(has),
		asked.dialog &&
			'The screen is a dialog, drawer or sheet over a page. Judge the dialog; the dimmed page behind it is not under review.',
		'Answer every checklist item. Set "pass" to false only when you can point at the defect in the picture or the text, and give the reason in one short sentence that names the text or element, so the drawing can be corrected. A passed item has an empty reason. Do not judge taste, and judge nothing that is not on the checklist.',
		'Checklist:\n' + items.map((item) => '- ' + item.id + ': ' + item.rule).join('\n'),
		'Visible text of the artboard, in reading order' +
			(text.length > shownText ? ' (cut after ' + shownText + ' characters)' : '') +
			':\n"""\n' +
			text.slice(0, shownText) +
			'\n"""',
		'Return {"items":[{"id","pass","reason"}]} with exactly one item per checklist id, in the order of the checklist.'
	]
		.filter(Boolean)
		.join('\n\n');
}

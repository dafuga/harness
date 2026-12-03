// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { behindFailure, behindSeen, dialogAlone, pictureWithoutScrim } from './designBehindCheck';
import { composeBehind } from './designBehindCompose';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { PictureCheck } from './designReferenceDrawing.types';
import type {
	BehindReceipt,
	PageBehind,
	PageBehindPlan,
	ReportedBehind,
	SavedBehind
} from './designPageBehind.types';

const replaces = ' This replaces what was said above about the backdrop of a dialog.';
const quoted = (texts: string[]) => texts.map((text) => '"' + text + '"').join('; ');
const box = (board: NonNullable<PageBehindPlan['board']>) =>
	board.size.width + 'x' + board.size.height;

/** What a drawing model is told about the page behind the dialog it draws. @pure */
function behindPrompt(layout: ReferenceLayout, { page, items, board }: PageBehindPlan): string {
	const dialog = '\n\nThis screen is a dialog over the page ' + page + '. ';
	if (layout === 'phone')
		return (
			dialog +
			'On the phone it is a sheet that fills the artboard: draw no page behind it, no dimmed area and no scrim.' +
			replaces
		);
	if (board)
		return (
			dialog +
			'The approved design of that page is laid behind your drawing, under a scrim, by the tool. Draw only the dialog, placed where a dialog of this app sits: no page content, and no backdrop, overlay or scrim of your own, so everything outside the dialog stays transparent. The artboard is exactly ' +
			(box(board) + ', the size of that page; write that height in place of HEIGHT.') +
			replaces
		);
	return (
		dialog +
		'Draw that page behind it in the same look, inside one element marked data-behind that fills the artboard: the app frame and the page' +
		(items.length ? ' with these texts of it: ' + quoted(items) : ' with the content it holds') +
		'. Real content, never bars or blank boxes in its place. Over it put one element marked data-scrim that dims the whole page, then the dialog. The colours are measured with the scrim taken off.' +
		replaces
	);
}

/** The saved page laid behind a drawn dialog; a drawing of another size than that page fails. */
function laid(html: string, plan: PageBehindPlan): string {
	const board = plan.board!;
	const size = artboardSize(html);
	if (size?.width !== board.size.width || size.height !== board.size.height)
		throw new ExpectedCliError(
			'desktop artboard: a dialog over ' +
				(plan.page + ' is drawn at ' + box(board) + ', the size of that page: declare ') +
				('<meta name="artboard-size" content="' + box(board) + '">.')
		);
	if (!/<body[^>]*>/i.test(html))
		throw new ExpectedCliError('desktop artboard: the dialog needs a <body> to sit in.');
	return composeBehind(html, board.html, plan.page);
}

/** A screen that is a page of its own: nothing is laid, asked or measured behind it. */
const ownPage: PageBehind = {
	prompt: () => '',
	compose: (_, made) => made,
	check: (_, compare) => compare
};

/** The picture check of a layout: the backdrop first, then the look with the scrim taken off. */
function measured(
	layout: ReferenceLayout,
	plan: PageBehindPlan,
	receipt: BehindReceipt,
	compare: PictureCheck
): PictureCheck {
	return async (shown, picture) => {
		const seen = await behindSeen(shown);
		if (layout === 'desktop') receipt.shown[layout] = Math.round(seen.shown * 100) / 100;
		const failure =
			behindFailure(layout, seen, plan) ??
			(await compare(shown, seen.marked ? await pictureWithoutScrim(shown) : picture));
		// The defect scans that follow measure the dialog alone, not it against the page behind.
		if (!failure) await dialogAlone(shown);
		return failure;
	};
}

/**
 * How a styled drawing treats the page behind a dialog. The page is the saved design named with
 * --over, else the saved design the reader of the old screen named, else the page that reader
 * described; without any, the screen is a page of its own and is drawn as before. On the desktop
 * a saved design is laid behind the dialog by the command; on the phone the dialog is a sheet.
 */
export function pageBehind(reported?: ReportedBehind | null, saved?: SavedBehind): PageBehind {
	const page = saved?.page ?? reported?.page;
	if (!page) return ownPage;
	const items = reported?.items ?? [];
	const receipt: BehindReceipt = { page, shown: {} };
	const plans = new Map<ReferenceLayout, PageBehindPlan>();
	const plan = (layout: ReferenceLayout) => plans.get(layout) ?? { page, items };
	return {
		receipt,
		prompt(layout, width) {
			const boards = layout === 'desktop' && saved ? saved.boards : [];
			const board = boards.find((made) => made.size.width === width);
			plans.set(layout, { page, items, board });
			if (board) receipt.saved = board.path;
			return behindPrompt(layout, plan(layout));
		},
		compose: (layout, made) =>
			plan(layout).board ? { ...made, html: laid(made.html, plan(layout)) } : made,
		check: (layout, compare) => measured(layout, plan(layout), receipt, compare)
	};
}

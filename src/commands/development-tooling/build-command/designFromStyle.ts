// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import {
	contentInventory,
	inventoryPrompt,
	itemTexts,
	styledHeights,
	stylePrompt
} from './designContentInventory';
import type { Drawn, DrawTools, StyledDrawing } from './designFromReferences.types';
import {
	checkArtboard,
	layoutPictures,
	layoutReference,
	layoutSize,
	referenceLayouts
} from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { checkExamples, checkNoFixtureItems, checkNoPlaceholders } from './designExampleValues';
import { drawingReviewer } from './designDrawingReview';
import { climb, drawArtboard } from './designReferenceDrawing';
import { tokenBlock } from './designArtboardTokens';
import type { TokenBlock } from './designArtboardTokens.types';
import { tokenChecked } from './designTokenColours';
import { largestFills, pictureFills } from './designReferenceFills';
import { renderedCheck, shrunkPictures } from './designReferenceRender';
import { pageBehind } from './designPageBehind';
import { savedBehind, stylePictures } from './designStyleInputs';
import type { StyleSources } from './designStyleInputs.types';
import { styleCheck } from './designStyleScore';

const pinned = ({ path, sha256 }: { path: string; sha256: string }) => ({ path, sha256 });

/** The colour tokens the saved style designs define; nothing when only pictures set the style. */
const savedTokens = (sources: StyleSources): TokenBlock | undefined =>
	tokenBlock(sources.style.flatMap((source) => ('html' in source ? source.html : [])));

/** Where the tokens both layouts share came from and how many there are, for the receipt. */
const tokenReceipt = (tokens: TokenBlock | undefined, saved: boolean): StyledDrawing['tokens'] =>
	tokens && {
		from: saved ? 'style designs' : 'desktop drawing',
		names: Object.keys(tokens.light).length
	};

/** A layout is shown this many style pictures at most, so each stays large enough to read. */
const shownStyles = 3;

/**
 * Draw each layout in the look of the style pictures, holding what the old screen holds. The old
 * screen is read once into a text inventory; no drawing model is shown it, and no drawing is
 * compared with it.
 */
export async function drawStyled(
	root: string,
	target: string,
	sources: StyleSources,
	tools: DrawTools
): Promise<StyledDrawing> {
	const { browser } = tools;
	const style = await stylePictures(browser, sources.style);
	const inventory = await readInventory(target, sources, tools);
	const texts = itemTexts(inventory.items);
	const behind = pageBehind(inventory.over, await savedBehind(root, inventory.over, sources));
	const palette = await Promise.all(style.map((p) => pictureFills(browser, p.bytes, p)));
	const drawn: Drawn = {};
	const scores: StyledDrawing['scores'] = {};
	const beside = {
		style: layoutReference(style, 'desktop')?.bytes,
		dialog: Boolean(behind.receipt)
	};
	const review = drawingReviewer(tools, { target, ...beside });
	const saved = savedTokens(sources);
	let tokens = saved;
	for (const layout of referenceLayouts) {
		const { artboard, own } = await drawStyledLayout(
			{ root, target, layout, style, palette, inventory, texts, behind, tokens, scores },
			tools,
			review
		);
		drawn[layout] = artboard;
		// With no saved design to take tokens from, the first layout's own are given to the next.
		tokens ??= tokenBlock([own]);
	}
	return {
		drawn,
		style: style.map(pinned),
		content: sources.content.map(pinned),
		inventory,
		scores,
		tokens: tokenReceipt(tokens, Boolean(saved)),
		behind: behind.receipt
	};
}

/** Draw, measure and review one styled layout, returning the accepted artboard and its raw HTML. */
async function drawStyledLayout(
	ctx: {
		root: string;
		target: string;
		layout: ReferenceLayout;
		style: Awaited<ReturnType<typeof stylePictures>>;
		palette: Awaited<ReturnType<typeof pictureFills>>[];
		inventory: Awaited<ReturnType<typeof readInventory>>;
		texts: string[];
		behind: ReturnType<typeof pageBehind>;
		tokens: TokenBlock | undefined;
		scores: StyledDrawing['scores'];
	},
	{ session, browser }: DrawTools,
	review: ReturnType<typeof drawingReviewer>
) {
	const { root, target, layout, style, palette, inventory, texts, behind, tokens, scores } = ctx;
	const { run } = session;
	const shown = layoutPictures(style, layout).slice(0, shownStyles);
	const { width } = layoutSize(style, layout);
	const fills = largestFills(palette[style.indexOf(shown[0])]);
	const styled = await stylePrompt(root, target, shown, {
		layout,
		width,
		inventory,
		fills,
		tokens
	});
	const images = await shrunkPictures(browser, shown, { run, prefix: 'style-' + layout });
	const step = { stage: layout, prompt: styled + behind.prompt(layout, width), images };
	let own = '';
	let accepted: Drawn[ReferenceLayout];
	const artboard = await drawArtboard(session, step, async (answer, n) => {
		const checked = tokenChecked(layout, answer, tokens);
		checkNoPlaceholders(layout, checked.html, texts);
		const made = behind.compose(layout, checked);
		own = checked.html;
		const size = declaredSize(layout, width, made.html);
		checkArtboard(layout, size)(made);
		const record = (measured: NonNullable<StyledDrawing['scores'][ReferenceLayout]>) => {
			scores[layout] = measured;
		};
		const compare = behind.check(layout, styleCheck(browser, { size, palette, texts, record }));
		const shot = await renderedCheck(browser, made, {
			size,
			run,
			file: `step-${layout}-${n}.png`,
			compare
		});
		const halt = await review(layout, n, shot);
		if (!halt) accepted = { ...made, size };
		return halt;
	});
	return { artboard: { ...artboard, ...accepted! }, own };
}

/**
 * Read the old screen once, pictures and source, into the text inventory of what it holds. A
 * screen known from source alone has its template slots turned into example values here, once.
 */
async function readInventory(
	target: string,
	sources: StyleSources,
	{ session, browser }: DrawTools
) {
	const old = sources.content.flatMap((file) => (file.picture ? [file.picture] : []));
	const prefix = { run: session.run, prefix: 'content' };
	return climb(
		session,
		{
			stage: 'content',
			prompt: inventoryPrompt(target, sources.content, sources.goal, sources.pages),
			images: old.length ? await shrunkPictures(browser, old, prefix) : [],
			schema: contentInventory
		},
		(made) => (old.length ? checkNoFixtureItems(made.items) : checkExamples(made.items))
	);
}

/** A styled artboard declares its own height; its width is the layout's. */
function declaredSize(layout: ReferenceLayout, width: number, html: string): ArtboardSize {
	const size = artboardSize(html);
	const { least, most } = styledHeights;
	if (size?.width !== width || size.height < least || size.height > most)
		throw new ExpectedCliError(
			layout +
				' artboard: declare <meta name="artboard-size" content="' +
				(width + 'xHEIGHT"> with a height from ' + least + ' to ' + most + '.')
		);
	return size;
}

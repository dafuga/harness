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
import { checkExamples, checkNoPlaceholders } from './designExampleValues';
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
	const { session, browser } = tools;
	const { run } = session;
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
		const shown = layoutPictures(style, layout).slice(0, shownStyles);
		const { width } = layoutSize(style, layout);
		const fills = largestFills(palette[style.indexOf(shown[0])]);
		const asked = { layout, width, inventory, fills, tokens };
		const styled = await stylePrompt(root, target, shown, asked);
		const images = await shrunkPictures(browser, shown, { run, prefix: 'style-' + layout });
		const step = { stage: layout, prompt: styled + behind.prompt(layout, width), images };
		let own = '';
		const artboard = await drawArtboard(session, step, async (answer, n) => {
			// The tool writes the shared tokens into the answer before anything is laid or measured.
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
			const file = `step-${layout}-${n}.png`;
			const halt = await review(
				layout,
				n,
				await renderedCheck(browser, made, { size, run, file, compare })
			);
			if (!halt) drawn[layout] = { ...made, size };
			return halt;
		});
		drawn[layout] = { ...artboard, ...drawn[layout]! };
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
		(made) => (old.length ? undefined : checkExamples(made.items))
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

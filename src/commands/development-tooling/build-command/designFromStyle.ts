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
	layoutSize,
	referenceLayouts
} from './designReferenceArtboards';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { climb, drawArtboard } from './designReferenceDrawing';
import { largestFills, pictureFills } from './designReferenceFills';
import { renderedCheck, shrunkPictures } from './designReferenceRender';
import { pageBehind } from './designPageBehind';
import { savedBehind, stylePictures } from './designStyleInputs';
import type { StyleSources } from './designStyleInputs.types';
import { styleCheck } from './designStyleScore';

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
	const old = sources.content.flatMap((file) => (file.picture ? [file.picture] : []));
	const inventory = await climb(
		session,
		{
			stage: 'content',
			prompt: inventoryPrompt(target, sources.content, sources.goal, sources.pages),
			images: old.length ? await shrunkPictures(browser, old, { run, prefix: 'content' }) : [],
			schema: contentInventory
		},
		() => undefined
	);
	const texts = itemTexts(inventory.items);
	const behind = pageBehind(inventory.over, await savedBehind(root, inventory.over, sources));
	const palette = await Promise.all(style.map((p) => pictureFills(browser, p.bytes, p)));
	const drawn: Drawn = {};
	const scores: StyledDrawing['scores'] = {};
	for (const layout of referenceLayouts) {
		const shown = layoutPictures(style, layout).slice(0, shownStyles);
		const { width } = layoutSize(style, layout);
		const fills = largestFills(palette[style.indexOf(shown[0])]);
		const styled = await stylePrompt(root, target, shown, { layout, width, inventory, fills });
		const images = await shrunkPictures(browser, shown, { run, prefix: 'style-' + layout });
		const step = { stage: layout, prompt: styled + behind.prompt(layout, width), images };
		const artboard = await drawArtboard(session, step, async (answer, n) => {
			const made = behind.compose(layout, answer);
			const size = declaredSize(layout, width, made.html);
			checkArtboard(layout, size)(made);
			const record = (measured: NonNullable<StyledDrawing['scores'][ReferenceLayout]>) => {
				scores[layout] = measured;
			};
			const compare = behind.check(layout, styleCheck(browser, { size, palette, texts, record }));
			await renderedCheck(browser, made, { size, run, file: `step-${layout}-${n}.png`, compare });
			drawn[layout] = { ...made, size };
		});
		drawn[layout] = { ...artboard, ...drawn[layout]! };
	}
	const pinned = ({ path, sha256 }: { path: string; sha256: string }) => ({ path, sha256 });
	return {
		drawn,
		style: style.map(pinned),
		content: sources.content.map(pinned),
		inventory,
		scores,
		behind: behind.receipt
	};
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

// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { artboardSource } from '../../../services/planning-collaboration/design-canvas-service/artboardSource';
import {
	artboardPresets,
	parseArtboardSize
} from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import { DesignCanvasError } from '../../../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import { appStyleTokensConfig } from '../../../../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';
import { undefinedFailure } from './designArtboardTokens';
import { unescapeDoubleEscaped } from './designSectionSplit';
import { usesHubShell } from './designSharedShell';
import type {
	ReferenceAsk,
	ReferenceLayout,
	ReferencePicture
} from './designReferenceArtboards.types';

export const referenceArtboard = z.object({
	title: z.string().trim().min(1).max(120),
	html: z.string().min(1).transform(unescapeDoubleEscaped)
});
export const referenceLayouts: readonly ReferenceLayout[] = ['desktop', 'tablet', 'phone'];
export const presetSizes = {
	desktop: artboardPresets.desktop,
	tablet: artboardPresets.tablet,
	phone: artboardPresets.mobile
};
const phoneWidth = 600,
	tabletWidth = 1100;
/** How a layout is arranged when no picture shows it. */
const arranged: Record<ReferenceLayout, string> = {
	desktop: 'use the width for what stands beside the main piece.',
	tablet:
		'at most two columns, touch targets of at least 44px; keep any sidebar at 100% height and put status chips in the top header bar like desktop.',
	phone:
		'one main column for page sections (and a 2-column grid of content-height compact tiles for any list), a bottom tab bar, touch targets of at least 44px; use compact icon badges with counts in the top header bar for status items and never hide list items without a "Show N more" control.'
};
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const maxPictures = 8,
	maxPictureBytes = 5 * 1024 * 1024;

/** Read the approved pictures, refusing anything that is not a PNG before a model call. */
export async function readReferences(
	root: string,
	paths: string[],
	label = 'Reference picture'
): Promise<ReferencePicture[]> {
	if (paths.length > maxPictures)
		throw new ExpectedCliError('Give at most ' + maxPictures + ' reference pictures.');
	return Promise.all(
		paths.map(async (path) => {
			const bytes = await readFile(resolve(root, path)).catch(() => {
				throw new ExpectedCliError(label + ' ' + path + ' could not be read.');
			});
			if (!bytes.subarray(0, 8).equals(pngSignature))
				throw new ExpectedCliError(label + ' ' + path + ' is not a PNG.');
			if (bytes.length > maxPictureBytes)
				throw new ExpectedCliError(label + ' ' + path + ' is larger than 5 MB.');
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			return { path, bytes, sha256, width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
		})
	);
}

async function projectTokens(root: string) {
	const files = [appStyleTokensConfig.tokenFile, appStyleTokensConfig.themeFile];
	const texts = await Promise.all(
		files.map((f) => readFile(join(root, f), 'utf8').catch(() => ''))
	);
	return texts.filter(Boolean).join('\n');
}

const shows = (picture: ReferencePicture, layout: ReferenceLayout) => {
	if (picture.width <= phoneWidth) return layout === 'phone';
	return layout === (picture.width <= tabletWidth ? 'tablet' : 'desktop');
};

/** The pictures of one layout, by width; every picture when none shows that layout. */
export function layoutPictures(pictures: ReferencePicture[], layout: ReferenceLayout) {
	const own = pictures.filter((picture) => shows(picture, layout));
	return own.length ? own : pictures;
}

/** The pictures as a numbered list of file names, in the order they are attached. */
export const pictureOrder = (pictures: ReferencePicture[]): string =>
	pictures.map((p, i) => i + 1 + '. ' + basename(p.path)).join('; ');

/** The first picture that shows a layout, if any does. */
export const layoutReference = (pictures: ReferencePicture[], layout: ReferenceLayout) =>
	pictures.find((picture) => shows(picture, layout));

/** A layout is drawn at the size of its first picture, else at the preset size. */
export function layoutSize(pictures: ReferencePicture[], layout: ReferenceLayout): ArtboardSize {
	const own = layoutReference(pictures, layout);
	const size = own && parseArtboardSize(own.width + 'x' + own.height);
	return size ?? presetSizes[layout];
}

/** How a layout is arranged when no picture shows it; omit phone bottom tab bar for non-Hub pages. */
function layoutArrangement(layout: ReferenceLayout, target: string): string {
	if (layout === 'phone' && !usesHubShell(target)) {
		return arranged.phone.replace(', a bottom tab bar', '');
	}
	return arranged[layout];
}

/** What the pictures are to the layout being drawn, or that there are none. */
function pictureBrief(pictures: ReferencePicture[], layout: ReferenceLayout, target: string) {
	if (!pictures.length)
		return [
			'There are no reference pictures: design the ' +
				layout +
				' layout from the request and the project design tokens: ' +
				layoutArrangement(layout, target)
		];
	const order = pictureOrder(pictures);
	return [
		'The attached pictures are reference designs a person approved, in this order: ' + order + '.',
		pictures.some((picture) => shows(picture, layout))
			? 'They show this layout. Match them closely: layout, navigation, sections, every text, density, colours and type.'
			: 'None shows the ' +
				layout +
				' layout, so derive it from them with the same content, colours and type: ' +
				layoutArrangement(layout, target)
	];
}

/** The drawing request: what is asked, the pictures, the artboard rules and the design tokens. */
export async function referencePrompt(
	root: string,
	target: string,
	pictures: ReferencePicture[],
	ask: ReferenceAsk
) {
	const { layout, size, fills, brief } = ask;
	const box = size.width + 'x' + size.height;
	return [
		'Draw the ' + layout + ' layout of ' + target + ' as one design artboard of ' + box + '.',
		brief,
		...pictureBrief(pictures, layout, target),
		'Nothing may be wider than ' + size.width + 'px or need horizontal scrolling.',
		fills?.length &&
			'Measured on the picture of this layout, its largest flat colours by share of its area: ' +
				fills.join('; ') +
				'. Give each surface exactly the colour it has there; where a project token has another value, the picture wins.',
		...(await artboardRules(root, layout, box, ask.written))
	]
		.filter(Boolean)
		.join('\n\n');
}

/**
 * What every drawn artboard must be, whatever it is drawn from. Its colours are tokens it
 * defines after the project's, unless `written` tells of tokens the tool writes into it.
 */
export async function artboardRules(
	root: string,
	layout: ReferenceLayout,
	box: string,
	written?: string
): Promise<string[]> {
	const tokens = written ? '' : await projectTokens(root);
	const height = box.split('x')[1] ?? box;
	return [
		'Draw only real user-facing UI inside the page frame: never draw designer notes, explanatory notes, callouts or interaction/scrolling annotations as visible page text, even if a reference shows one.',
		'Make the outer layout shell and any desktop or tablet sidebar fill 100% of the artboard height (' +
			height +
			'px), never a shorter fixed height.',
		'Keep status/attention chips in the top header bar beside the page title on desktop and tablet (never at the bottom), and represent them as compact icon badges with counts in the phone top header bar. Keep every section, item and action consistent across all three sizes, and never hide phone list items without a visible "Show N more" control matching the omitted count.',
		'Draw every icon as an inline SVG shape, never as an empty box. Leave at least 6px between a chip or badge and the text beside it. Lay rows out in normal flow or flex, never at fixed top offsets or heights, so no text is drawn over another or cut off.',
		'The artboard is one complete HTML document with <meta name="artboard-size" content="' +
			box +
			'"> in its head, every style in one inline <style>, system fonts, and pictures as inline SVG.',
		'Forbidden: script, link, frame, iframe, object, embed, base, form (use <div role="search"> or <div> field groups instead), meta refresh, on* handler attributes and any external URL. Keep it under 200 KB.',
		written ??
			'Define the LIGHT colour tokens on :root (color-scheme: light), override DARK colour tokens under :root[data-theme="dark"] (color-scheme: dark), and use var(--token) for every colour so light renders light and dark renders dark.',
		...(tokens
			? [
					'Project design tokens; reuse these names and keep light on :root and dark under :root[data-theme="dark"]:\n' +
						tokens
				]
			: []),
		'Return {"title","html"} with a short title such as "Tasks: ' + layout + '".'
	];
}

/**
 * A measured failure sends the model up one rung: an artboard the canvas would refuse, or one
 * that reads a custom property it never defines.
 */
export function checkArtboard(layout: ReferenceLayout, size: ArtboardSize) {
	return (drawn: z.output<typeof referenceArtboard>) => {
		try {
			artboardSource({ ...drawn, size });
		} catch (error) {
			if (!(error instanceof DesignCanvasError)) throw error;
			throw new ExpectedCliError(layout + ' artboard: ' + error.message);
		}
		const unset = undefinedFailure(drawn.html);
		if (unset) throw new ExpectedCliError(layout + ' artboard: ' + unset);
	};
}

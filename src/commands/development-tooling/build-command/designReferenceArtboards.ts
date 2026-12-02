// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { artboardSource } from '../../../services/planning-collaboration/design-canvas-service/artboardSource';
import { artboardPresets } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { DesignCanvasError } from '../../../../packages/reports/src/models/planning-collaboration/DesignCanvasError';
import { appStyleTokensConfig } from '../../../../packages/reports/src/configs/shared-primitives/appStyleTokensConfig';
import type { ReferenceLayout, ReferencePicture } from './designReferenceArtboards.types';

export const referenceArtboard = z.object({
	title: z.string().trim().min(1).max(120),
	html: z.string().min(1)
});
export const referenceSizes = { desktop: artboardPresets.desktop, phone: artboardPresets.mobile };
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const maxPictures = 8,
	maxPictureBytes = 5 * 1024 * 1024;

/** Read the approved pictures, refusing anything that is not a PNG before a model call. */
export async function readReferences(root: string, paths: string[]): Promise<ReferencePicture[]> {
	if (paths.length > maxPictures)
		throw new ExpectedCliError('Give at most ' + maxPictures + ' reference pictures.');
	return Promise.all(
		paths.map(async (path) => {
			const bytes = await readFile(resolve(root, path)).catch(() => {
				throw new ExpectedCliError('Reference picture ' + path + ' could not be read.');
			});
			if (!bytes.subarray(0, 8).equals(pngSignature))
				throw new ExpectedCliError('Reference picture ' + path + ' is not a PNG.');
			if (bytes.length > maxPictureBytes)
				throw new ExpectedCliError('Reference picture ' + path + ' is larger than 5 MB.');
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

/** The drawing request: the pictures, the artboard rules and the project's design tokens. */
export async function referencePrompt(
	root: string,
	target: string,
	pictures: ReferencePicture[],
	layout: ReferenceLayout
) {
	const tokens = await projectTokens(root);
	const order = pictures.map((p, i) => i + 1 + '. ' + basename(p.path)).join('; ');
	const { width, height } = referenceSizes[layout];
	return [
		'Draw the ' +
			layout +
			' layout of ' +
			target +
			' as one design artboard of ' +
			width +
			'x' +
			height +
			'.',
		'The attached pictures are reference designs a person approved, in this order: ' + order + '.',
		'Match them closely: layout, navigation, sections, text, density, colours and type. A picture named Phone shows the phone layout; otherwise derive it from the desktop: one column, a bottom tab bar, touch targets of at least 44px and no horizontal overflow.',
		'The artboard is one complete HTML document with <meta name="artboard-size" content="WIDTHxHEIGHT"> in its head, every style in one inline <style>, system fonts, and pictures as inline SVG.',
		'Forbidden: script, link, frame, iframe, object, embed, form, meta refresh, on* handler attributes and any external URL. Keep it under 200 KB.',
		'Define colour tokens on :root, override them under :root[data-theme="dark"], and use var(--token) for every colour.',
		tokens &&
			'Project design tokens; reuse these names and values (dark is the default theme):\n' + tokens,
		'Return {"title","html"} with a short title such as "Tasks: ' + layout + '".'
	]
		.filter(Boolean)
		.join('\n\n');
}

/** A measured failure: an artboard the canvas would refuse sends the model up one rung. */
export function checkArtboard(layout: ReferenceLayout) {
	return (drawn: z.output<typeof referenceArtboard>) => {
		try {
			artboardSource({ ...drawn, size: referenceSizes[layout] });
		} catch (error) {
			if (!(error instanceof DesignCanvasError)) throw error;
			throw new ExpectedCliError(layout + ' artboard: ' + error.message);
		}
	};
}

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
import type { ReferencePicture } from './designReferenceArtboards.types';

const board = z.object({ title: z.string().trim().min(1).max(120), html: z.string().min(1) });
export const referenceArtboards = z.object({ desktop: board, phone: board });
export const referenceSizes = { desktop: artboardPresets.desktop, phone: artboardPresets.mobile };
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const maxPictures = 8,
	maxPictureBytes = 5 * 1024 * 1024;

/** Read the approved pictures, refusing anything that is not a PNG or JPEG before a model call. */
export async function readReferences(root: string, paths: string[]): Promise<ReferencePicture[]> {
	if (paths.length > maxPictures)
		throw new ExpectedCliError('Give at most ' + maxPictures + ' reference pictures.');
	return Promise.all(
		paths.map(async (path) => {
			const bytes = await readFile(resolve(root, path)).catch(() => {
				throw new ExpectedCliError('Reference picture ' + path + ' could not be read.');
			});
			const jpeg = bytes[0] === 0xff && bytes[1] === 0xd8;
			if (!jpeg && !bytes.subarray(0, 8).equals(pngSignature))
				throw new ExpectedCliError('Reference picture ' + path + ' is not a PNG or JPEG.');
			if (bytes.length > maxPictureBytes)
				throw new ExpectedCliError('Reference picture ' + path + ' is larger than 5 MB.');
			return { path, bytes, sha256: createHash('sha256').update(bytes).digest('hex') };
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
export async function referencePrompt(root: string, target: string, pictures: ReferencePicture[]) {
	const tokens = await projectTokens(root);
	const order = pictures.map((p, i) => i + 1 + '. ' + basename(p.path)).join('; ');
	return [
		'Draw ' + target + ' as two design artboards: desktop 1440x900 and phone 390x844.',
		'The attached pictures are reference designs a person approved, in this order: ' + order + '.',
		'Match them closely: layout, navigation, sections, text, density, colours and type. A picture named Phone shows the phone layout; otherwise derive it from the desktop: one column, a bottom tab bar, touch targets of at least 44px and no horizontal overflow.',
		'Each artboard is one complete HTML document with <meta name="artboard-size" content="WIDTHxHEIGHT"> in its head, every style in one inline <style>, system fonts, and pictures as inline SVG.',
		'Forbidden: script, link, frame, iframe, object, embed, form, meta refresh, on* handler attributes and any external URL. Keep each document under 200 KB.',
		'Define colour tokens on :root, override them under :root[data-theme="dark"], and use var(--token) for every colour.',
		tokens &&
			'Project design tokens; reuse these names and values (dark is the default theme):\n' + tokens,
		'Return {"desktop":{"title","html"},"phone":{"title","html"}} with short titles such as "Tasks: desktop".'
	]
		.filter(Boolean)
		.join('\n\n');
}

/** A measured failure: an artboard the canvas would refuse sends the model up one rung. */
export function checkArtboards(drawn: z.output<typeof referenceArtboards>) {
	for (const key of ['desktop', 'phone'] as const)
		try {
			artboardSource({ ...drawn[key], size: referenceSizes[key] });
		} catch (error) {
			if (!(error instanceof DesignCanvasError)) throw error;
			throw new ExpectedCliError(key + ' artboard: ' + error.message);
		}
}

// @harness-uid u_kw7hf3onif
import { readdir, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { pngPixels } from './pngPixels';
import type { DesignProof, PartPicture, Picture } from './partPicture.types';

/**
 * The built picture the browser saved, with the part's box kept inside it. The page has no
 * box of its own: it is held against the design at the same region of the viewport.
 */
export async function builtPicture(proof: DesignProof): Promise<PartPicture | undefined> {
	const bytes = proof.seen && (await readFile(proof.shot).catch(() => undefined));
	if (!bytes || !proof.seen) return undefined;
	const picture = pngPixels(bytes);
	const { x, y, ...asked } = proof.whole ? proof.picture.box : proof.seen;
	const width = Math.min(asked.width, picture.width - x);
	const height = Math.min(asked.height, picture.height - y);
	return width > 0 && height > 0 ? { ...picture, box: { x, y, width, height } } : undefined;
}

/** Keep a picture of the part under its real size; one an earlier round left at another size goes. */
export async function keepBuilt(shot: string, { width, height }: Picture): Promise<string> {
	const stem = basename(shot).replace(/\.png$/, '-');
	const old = (await readdir(dirname(shot))).filter((name) => name.startsWith(stem));
	await Promise.all(old.map((name) => rm(join(dirname(shot), name), { force: true })));
	const sized = shot.replace(/\.png$/, `-${width}x${height}.png`);
	await rename(shot, sized);
	return sized;
}

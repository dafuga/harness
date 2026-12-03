// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PublishedPlan } from './buildTask.types';
import { readPageDesign } from './pageDesignManifest';

const declared = /<meta[^>]+name=["']artboard-size["'][^>]+content=["'](\d{2,4})x(\d{2,4})["']/i;
const desktop = { width: 1440, height: 900 };
const whole = (value: unknown): value is number => Number.isInteger(value) && Number(value) > 0;

/** Pure: the size an artboard declares in its `artboard-size` meta; none when it declares none. */
export function declaredSize(html: string): { width: number; height: number } | undefined {
	const [, width, height] = declared.exec(html) ?? [];
	return width ? { width: Number(width), height: Number(height) } : undefined;
}

/** The viewport of the exact render the plan measured, when its run folder recorded one. */
async function measuredSize(folder: string) {
	const text = await readFile(join(folder, 'artboard-render.json'), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const { viewport } = JSON.parse(text) as { viewport?: { width?: unknown; height?: unknown } };
	const { width, height } = viewport ?? {};
	return whole(width) && whole(height) ? { width, height } : undefined;
}

/**
 * The size the plan measured the desktop artboard at, so built parts are pictured at the same
 * size: the viewport its run folder recorded, else the size the approved artboard declares,
 * else 1440x900, the size an artboard without a declared size is measured at.
 */
export async function readDesignViewport(
	root: string,
	plan: Pick<PublishedPlan, 'name' | 'folder'>
): Promise<{ width: number; height: number }> {
	try {
		const measured = await measuredSize(join(root, plan.folder));
		if (measured) return measured;
		const design = await readPageDesign(root, plan.name);
		return declaredSize(await design.tree.read(design.artboards[0].path)) ?? desktop;
	} catch {
		return desktop;
	}
}

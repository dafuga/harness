// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import type { DesignBox } from './buildPartRows.types';
import type { ElementLooks } from './designLook.types';
import { measureScheme } from './designRender';
import type { CapturedLooks, SavePlanLooksMeta, StoredPlanLooks } from './designSavedLooks.types';
import type { ThemeName } from './designSizes';
import type { ElementLook } from './part-tester/partLook.types';

const savedLooksRecord = z.object({
	blob: z.string().min(7),
	viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() }),
	elementIdScheme: z.string().min(1),
	host: z.string().min(1).optional(),
	theme: z.enum(['light', 'dark']),
	elementsHash: z.string().min(16),
	tokens: z.record(z.string(), z.string()),
	looks: z.array(z.tuple([z.string(), z.unknown()]))
});

/** The file a plan run keeps beside its render: the exact looks read in one theme at plan time. */
export const planLooksFile = (theme: ThemeName) =>
	theme === 'dark' ? 'artboard-looks.dark.json' : 'artboard-looks.json';

/** Pure: stable sha256 digest of element ids and boxes so stored looks stay bound to elements.json. */
export function elementsDigest(elements: { id: string; rect: DesignBox }[]): string {
	const canonical = elements.map(({ id, rect: { x, y, width, height } }) => [
		id,
		x,
		y,
		width,
		height
	]);
	return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

/** Writes the artboard looks captured at plan time so build reads the exact same render. */
export async function savePlanLooks(
	run: string,
	meta: SavePlanLooksMeta,
	captured: CapturedLooks
): Promise<void> {
	const payload = {
		blob: meta.blob,
		viewport: meta.viewport,
		elementIdScheme: measureScheme,
		host: hostname(),
		theme: meta.theme,
		elementsHash: elementsDigest(meta.elements),
		tokens: captured.tokens,
		looks: [...captured.looks.entries()]
	};
	await writeFile(join(run, planLooksFile(meta.theme)), JSON.stringify(payload, null, 2) + '\n');
}

/**
 * Reads the looks a plan captured in one theme, when present and still bound to the exact
 * `elements.json` rectangles. Returns undefined for older plans or when elements.json changed.
 */
export async function savedPlanLooks(
	root: string,
	folder: string | undefined,
	theme: ThemeName,
	plan: { id: string; rect: DesignBox }[]
): Promise<StoredPlanLooks | undefined> {
	if (!folder) return undefined;
	const text = await readFile(join(root, folder, planLooksFile(theme)), 'utf8').catch(
		() => undefined
	);
	if (text === undefined) return undefined;
	let parsed;
	try {
		parsed = savedLooksRecord.parse(JSON.parse(text));
	} catch {
		return undefined;
	}
	if (parsed.theme !== theme) return undefined;
	if (parsed.elementsHash !== elementsDigest(plan)) return undefined;
	const looks: ElementLooks = new Map(parsed.looks as [string, ElementLook][]);
	return {
		looks,
		tokens: parsed.tokens,
		viewport: parsed.viewport,
		count: looks.size,
		blob: parsed.blob,
		scheme: parsed.elementIdScheme
	};
}

// @harness-uid u_kw7hf3onif
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { SavedRender } from './designLook.types';

const record = z.object({
	html: z.string().regex(/^[\w.-]+\.html$/),
	blob: z.string().min(7),
	elementIdScheme: z.string().optional(),
	host: z.string().min(1).optional(),
	viewport: z.object({ width: z.number().int().positive(), height: z.number().int().positive() })
});

/** The one scheme this build numbers and measures elements by: places in the document's body. */
export const measureScheme = 'body-document-order';

/** The file a plan run keeps beside its tree: which markup it measured, and at what size. */
export const planRenderFile = 'artboard-render.json';

/**
 * The render a plan measured its elements in, when its run folder keeps one: the exact markup
 * and the exact viewport. Nothing for a plan that kept none. A record that names no readable
 * render is an error: another render would not be the one the plan's rectangles came from.
 */
export async function savedPlanRender(
	root: string,
	folder?: string
): Promise<SavedRender | undefined> {
	if (!folder) return undefined;
	const text = await readFile(join(root, folder, planRenderFile), 'utf8').catch(() => undefined);
	if (text === undefined) return undefined;
	const refuse = (why: string) => new Error(`The plan's saved render cannot be used: ${why}`);
	let parsed;
	try {
		parsed = record.parse(JSON.parse(text));
	} catch {
		throw refuse(`${planRenderFile} does not name its markup, blob and viewport.`);
	}
	const html = await readFile(join(root, folder, parsed.html), 'utf8').catch(() => {
		throw refuse(`${parsed.html} is not in the plan's run folder.`);
	});
	const { blob, viewport, elementIdScheme: scheme, host } = parsed;
	return { html, blob, viewport, ...(scheme ? { scheme } : {}), ...(host ? { host } : {}) };
}

/**
 * The picture of the whole artboard a plan run keeps: the one its render record names, else
 * `artboard-0.png`. A page the plan gives no image of its own is held against it.
 */
export async function artboardPicture(root: string, folder: string): Promise<string> {
	const text = await readFile(join(root, folder, planRenderFile), 'utf8').catch(() => '{}');
	const named = z.object({ image: z.string().regex(/^[\w.-]+\.png$/) }).safeParse(safeJson(text));
	return named.success ? named.data.image : 'artboard-0.png';
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

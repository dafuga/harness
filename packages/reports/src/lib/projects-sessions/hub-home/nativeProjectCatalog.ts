import { z } from 'zod';
import { explorerParts, type ProjectPart } from './ProjectsFactory';
import { previewFetcher, type ProjectPreviewRequest } from './nativeProjectPreview';
import type { AppViewerFetcher } from './appViewerAdapter.types';
import type { Review } from './prototypeReview.types';

const base = '/api/projects/harness/catalog';
const entry = z.object({ name: z.string().min(1), usedBy: z.array(z.string()) }).passthrough();
const catalog = z.object({
	project: z.literal('Harness'),
	source: z.literal('live'),
	pages: z.array(entry),
	components: z.array(entry),
	factories: z.array(entry)
});
const namedPng = /^\/api\/explore\/screenshot\/([a-z0-9-]{1,100}\.png)$/;

async function imageUrl(send: AppViewerFetcher, image: Review['images'][number]) {
	const file = namedPng.exec(z.object({ path: z.string() }).parse(image).path)?.[1];
	if (!file || !image.bytes || image.bytes > 8 * 1024 * 1024)
		throw Error('Unknown published image');
	const response = await send(base + '/' + file, { method: 'GET' });
	if (!response.ok) throw Error('Published image unavailable');
	const data = z
		.object({ file: z.literal(file), png: z.string().max(12 * 1024 * 1024) })
		.parse(await response.json());
	const bytes = Uint8Array.from(atob(data.png), (c) => c.charCodeAt(0));
	if (bytes.length !== image.bytes || !data.png.startsWith('iVBORw0KGgo'))
		throw Error('Invalid published image');
	const hash = await crypto.subtle.digest('SHA-256', bytes);
	const digest = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
	if (digest !== image.sha256) throw Error('Published image changed');
	return 'data:image/png;base64,' + data.png;
}

function nativePart(part: ProjectPart, send: AppViewerFetcher): ProjectPart {
	const review = part.published;
	const visible = { ...part, image: undefined };
	if (!review) return visible;
	const cache = new Map<string, Promise<string>>();
	const image: Review['image'] = async (target) => {
		const match = review.images.find(
			(i) => i.sha256 === target.sha256 && i.viewport === target.viewport
		);
		if (!match) throw Error('Unknown published image');
		const key = match.sha256;
		const loaded =
			cache.get(key) ??
			imageUrl(send, match).catch((error) => {
				cache.delete(key);
				throw error;
			});
		cache.set(key, loaded);
		return loaded;
	};
	const cover = review.images.find((i) => 'path' in i && i.path === part.image) ?? review.images[0];
	return { ...visible, published: { ...review, image }, thumbnail: () => image(cover) };
}

/** Only the authenticated native grant may load deployed catalog metadata or PNGs. */
export async function readNativeCatalog(projectPreviewRequest: ProjectPreviewRequest) {
	const send = previewFetcher({ projectPreviewRequest }, 'harness')!;
	const response = await send(base, { method: 'GET' });
	if (!response.ok) throw Error('Catalog unavailable');
	const snapshot = await response.json();
	const parsed = catalog.parse(snapshot);
	return explorerParts(parsed as unknown as Parameters<typeof explorerParts>[0]).map((part) =>
		nativePart(part, send)
	);
}

export function watchThumbnail(part: ProjectPart, show: (url?: string) => void) {
	let active = true;
	show(part.image);
	if (!part.image && part.thumbnail)
		part.thumbnail().then(
			(url) => {
				if (active) show(url);
			},
			() => {}
		);
	return () => {
		active = false;
	};
}

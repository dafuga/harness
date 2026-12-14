// @pure helpers behind ExplorerCaptureGallery. The matrix is every declared
// state at desktop, tablet and phone. A slot shows only when a real
// TestFactory capture resolves an image URL, its build and its capture
// time; design artboards and incomplete records stay explicit missing
// text, so no fake image can enter the gallery.
import type {
	ExplorerDevice,
	ExplorerGalleryInput,
	ExplorerGalleryItem,
	ExplorerGalleryStateGroup,
	ExplorerProofCapture
} from './explorerCaptureGallery.types';

export type {
	ExplorerCatalogCounts,
	ExplorerCaptureGalleryProps,
	ExplorerDevice,
	ExplorerGalleryInput,
	ExplorerGalleryItem,
	ExplorerGalleryState,
	ExplorerGalleryStateGroup,
	ExplorerProofCapture
} from './explorerCaptureGallery.types';

export const EXPLORER_DEVICES: readonly ExplorerDevice[] = ['desktop', 'tablet', 'phone'];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const ISO_TS_RE = /\b(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})\b/g;

/** Pure human-readable formatter for ISO timestamps in gallery captions (keeps non-ISO text unchanged). */
export function formatCaptureTime(raw: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.exec(
		raw.trim()
	);
	if (!m) return raw;
	const monthIdx = Number(m[2]) - 1;
	const day = Number(m[3]);
	const mon = SHORT_MONTHS[monthIdx];
	if (!mon || day < 1 || day > 31) return raw;
	return `${mon} ${day}, ${m[4]}:${m[5]}`;
}

/** Format any embedded raw ISO timestamps in a gallery caption so legacy pinned fixtures render cleanly. */
export function formatGalleryCaption(caption: string): string {
	return caption.replace(ISO_TS_RE, (match) => formatCaptureTime(match));
}

/** The device column a recorded viewport belongs to; null never shows. */
export function deviceOfViewport(viewport: string): ExplorerDevice | null {
	const name = viewport.toLowerCase();
	if (/mobile|phone|iphone/.test(name)) return 'phone';
	if (/tablet|ipad/.test(name)) return 'tablet';
	if (/desktop|laptop/.test(name)) return 'desktop';
	const width = Number(name.match(/\d+/)?.[0]);
	if (width > 0) {
		if (width < 700) return 'phone';
		if (width < 1100) return 'tablet';
		return 'desktop';
	}
	return null;
}

function usable(capture: ExplorerProofCapture): boolean {
	return Boolean(capture.url.trim() && capture.build.trim() && capture.capturedAt.trim());
}

function later(next: ExplorerProofCapture, current: ExplorerProofCapture): boolean {
	const a = Date.parse(next.capturedAt);
	const b = Date.parse(current.capturedAt);
	if (!Number.isNaN(a) && !Number.isNaN(b)) return a >= b;
	return next.capturedAt >= current.capturedAt;
}

function latestBySlot(
	captures: readonly ExplorerProofCapture[]
): Map<string, ExplorerProofCapture> {
	const bySlot = new Map<string, ExplorerProofCapture>();
	for (const capture of captures) {
		const device = deviceOfViewport(capture.viewport);
		if (!device) continue;
		const key = `${capture.state}|${device}`;
		const current = bySlot.get(key);
		if (!current || later(capture, current)) bySlot.set(key, capture);
	}
	return bySlot;
}

function slot(
	stateId: string,
	stateTitle: string,
	device: ExplorerDevice,
	found: ExplorerProofCapture | undefined
): ExplorerGalleryItem {
	const base = { id: `${stateId}|${device}`, state: stateId, stateTitle, device };
	if (found && usable(found)) {
		const caption = `Captured from build ${found.build} at time ${formatCaptureTime(found.capturedAt)}`;
		return {
			...base,
			missing: false,
			url: found.url,
			build: found.build,
			capturedAt: found.capturedAt,
			caption,
			note: caption
		};
	}
	if (found) {
		return {
			...base,
			missing: true,
			note: `A TestFactory capture is recorded for ${stateTitle} at ${device}, but its image, build or time is not available.`
		};
	}
	return {
		...base,
		missing: true,
		note: `No TestFactory capture recorded for ${stateTitle} at ${device}.`
	};
}

/** Every declared state at each device: its real capture or its stated gap. */
export function buildExplorerGallery(input: ExplorerGalleryInput): ExplorerGalleryItem[] {
	const bySlot = latestBySlot(input.captures);
	return input.states.flatMap((state) =>
		EXPLORER_DEVICES.map((device) =>
			slot(state.id, state.title, device, bySlot.get(`${state.id}|${device}`))
		)
	);
}

/** Shown-capture navigation for the keyboard lightbox; missing slots are skipped. */
export function moveGallerySelection(
	items: readonly ExplorerGalleryItem[],
	selectedId: string,
	offset: number
): string | null {
	const shown = items.filter((item) => !item.missing);
	if (!shown.length) return null;
	const index = shown.findIndex((item) => item.id === selectedId);
	const from = index < 0 ? 0 : index;
	return shown[(from + offset + shown.length) % shown.length].id;
}

/** Group gallery matrix items by state in their original declaration order. */
export function groupGalleryByState(
	items: readonly ExplorerGalleryItem[]
): ExplorerGalleryStateGroup[] {
	const groups: ExplorerGalleryStateGroup[] = [];
	const byState = new Map<string, ExplorerGalleryStateGroup>();
	for (const item of items) {
		let group = byState.get(item.state);
		if (!group) {
			group = { state: item.state, stateTitle: item.stateTitle, items: [] };
			byState.set(item.state, group);
			groups.push(group);
		}
		group.items.push(item);
	}
	return groups;
}

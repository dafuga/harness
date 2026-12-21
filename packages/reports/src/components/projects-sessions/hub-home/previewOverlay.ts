import type {
	MissingPlatformNote,
	OverlayLabelItem,
	PartTappedMessage,
	PreviewPlatformScreenSize
} from './previewHeader.types';

const SAFE_PART_RE = /^[\w.-]{1,60}$/;

export function buildPartTappedMessage(input: {
	part: string;
	project: string;
	from: 'app' | 'prototype';
	env?: string;
	screen?: PreviewPlatformScreenSize;
	platform?: string;
	side?: 'left' | 'right';
}): PartTappedMessage {
	return {
		type: 'harness:part-tapped',
		v: 1,
		part: input.part,
		project: input.project,
		from: input.from,
		...(input.env ? { env: input.env } : {}),
		screen: input.screen ?? 'auto',
		...(input.platform ? { platform: input.platform } : {}),
		side: input.side ?? 'right'
	};
}

function readScreen(value: unknown): PreviewPlatformScreenSize {
	return value === 'phone' || value === 'tablet' || value === 'desktop' ? value : 'auto';
}

function readOptionalString(value: unknown): string | undefined {
	return typeof value === 'string' && value ? value : undefined;
}

function isValidPartTapRecord(data: unknown): data is Record<string, unknown> {
	if (!data || typeof data !== 'object' || Array.isArray(data)) return false;
	const rec = data as Record<string, unknown>;
	return rec.type === 'harness:part-tapped' && rec.v === 1;
}

export function parsePartTappedMessage(data: unknown): PartTappedMessage | null {
	if (!isValidPartTapRecord(data)) return null;
	const part = typeof data.part === 'string' ? data.part : '';
	const project = typeof data.project === 'string' ? data.project.trim() : '';
	if (!SAFE_PART_RE.test(part) || !project) return null;
	const env = readOptionalString(data.env);
	const platform = readOptionalString(data.platform);
	return {
		type: 'harness:part-tapped',
		v: 1,
		part,
		project,
		from: data.from === 'app' ? 'app' : 'prototype',
		...(env ? { env } : {}),
		screen: readScreen(data.screen),
		...(platform ? { platform } : {}),
		side: data.side === 'left' ? 'left' : 'right'
	};
}

export function attachPartTappedListener(
	origin: string | null,
	getFrame: () => HTMLIFrameElement | undefined,
	onTap: (message: PartTappedMessage) => void
): () => void {
	function handleMessage(event: MessageEvent) {
		const frame = getFrame();
		if (!frame || event.source !== frame.contentWindow) return;
		if (origin !== null && event.origin !== origin) return;
		const parsed = parsePartTappedMessage(event.data);
		if (parsed) onTap(parsed);
	}
	window.addEventListener('message', handleMessage);
	return () => window.removeEventListener('message', handleMessage);
}

function readPartId(el: Element): string | null {
	const marker = el.getAttribute('data-m') ?? el.getAttribute('data-part');
	const name = marker?.trim().split(/\s+/)[0] ?? '';
	return SAFE_PART_RE.test(name) ? name : null;
}

function placeLabel(
	rawX: number,
	rawY: number,
	placed: Array<{ x: number; y: number }>
): { x: number; y: number } {
	let y = rawY;
	for (let k = 0; k < 5; k++) {
		if (!placed.some((p) => Math.abs(p.x - rawX) < 130 && Math.abs(p.y - y) < 19)) break;
		y += 20;
	}
	const point = { x: rawX, y };
	placed.push(point);
	return point;
}

function countParts(elements: readonly Element[]): Map<string, number> {
	const counts = new Map<string, number>();
	for (const el of elements) {
		const id = readPartId(el);
		if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
	}
	return counts;
}

function measureNote(
	el: Element,
	id: string,
	bounds: DOMRect,
	platformId?: string
): MissingPlatformNote | null {
	const noteText = el.getAttribute('data-pfn');
	if (!el.classList.contains('plf-off') || !noteText || !platformId) return null;
	const rect = el.getBoundingClientRect();
	return {
		partId: id,
		platformId,
		text: noteText,
		x: Math.max(4, rect.left - bounds.left + 10),
		y: Math.max(4, rect.bottom - bounds.top - 26)
	};
}

function pageLabelFor(
	bounds: DOMRect,
	opts: { pageName?: string; pageFactory?: string }
): OverlayLabelItem[] {
	if (!opts.pageName) return [];
	return [
		{
			id: opts.pageName,
			name: opts.pageName,
			factory: opts.pageFactory,
			count: 1,
			isPage: true,
			x: Math.max(8, bounds.width - 10),
			y: 6
		}
	];
}

function buildLabelForElement(
	el: Element,
	bounds: DOMRect,
	counts: Map<string, number>,
	placed: Array<{ x: number; y: number }>
): OverlayLabelItem | null {
	const id = readPartId(el);
	const rect = el.getBoundingClientRect();
	if (!id || !rect.width || !rect.height) return null;
	const pos = placeLabel(
		Math.max(2, Math.min(rect.left - bounds.left + 10, bounds.width - 90)),
		Math.max(2, rect.top - bounds.top - 9),
		placed
	);
	return {
		id,
		name: id,
		factory: el.getAttribute('data-factory') ?? undefined,
		count: counts.get(id) ?? 1,
		unavailable: el.classList.contains('plf-off'),
		...pos
	};
}

export function collectOverlayLabels(
	container: Element,
	opts: { pageName?: string; pageFactory?: string; platformId?: string } = {}
): { labels: OverlayLabelItem[]; notes: MissingPlatformNote[] } {
	const bounds = container.getBoundingClientRect();
	const elements = Array.from(container.querySelectorAll('[data-m], [data-part]'));
	const counts = countParts(elements);
	const labels = pageLabelFor(bounds, opts);
	const notes: MissingPlatformNote[] = [];
	const seen = new Set<string>();
	const placed: Array<{ x: number; y: number }> = [];
	for (const el of elements) {
		const id = readPartId(el);
		if (!id || seen.has(id)) continue;
		const item = buildLabelForElement(el, bounds, counts, placed);
		if (!item) continue;
		seen.add(id);
		labels.push(item);
		const note = measureNote(el, id, bounds, opts.platformId);
		if (note) notes.push(note);
	}
	return { labels, notes };
}

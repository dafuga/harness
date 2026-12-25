import type {
	CompareCommentProgress,
	ComparePageRef,
	CompareScreenSize,
	ScrollSyncState,
	ScrollTarget,
	VisualReview
} from './CompareView.types';
import type { CompareKey } from './VersionPicker.types';

export type { ScrollSyncState, ScrollTarget };

export const COMPARE_SCROLL_MUTE_MS = 120;

export const COMPARE_SCREEN_SIZES: readonly {
	readonly id: CompareScreenSize;
	readonly label: string;
}[] = [
	{ id: 'auto', label: 'Auto' },
	{ id: 'phone', label: 'Phone' },
	{ id: 'tablet', label: 'Tablet' },
	{ id: 'desktop', label: 'Desktop' }
];

export function screenSizeLabel(size: CompareScreenSize): string {
	return COMPARE_SCREEN_SIZES.find((item) => item.id === size)?.label ?? 'Auto';
}

export function leftPageChipLabel(
	pages: readonly ComparePageRef[],
	leftPageIndex: number,
	size: CompareScreenSize
): string {
	const page = pages.find((item) => item.index === leftPageIndex) ?? pages[leftPageIndex];
	const name = page?.name || 'Page';
	return size === 'auto' ? name : `${name}, ${screenSizeLabel(size)}`;
}

export function syncScrollOffset(
	source: ScrollTarget,
	target: ScrollTarget | null | undefined,
	state: ScrollSyncState,
	now: number
): boolean {
	if (!target) return false;
	if (state.muted === source && now < state.until) return false;
	if (
		Math.abs(target.scrollTop - source.scrollTop) < 1 &&
		Math.abs(target.scrollLeft - source.scrollLeft) < 1
	) {
		return false;
	}
	state.muted = target;
	state.until = now + COMPARE_SCROLL_MUTE_MS;
	target.scrollTop = source.scrollTop;
	target.scrollLeft = source.scrollLeft;
	return true;
}

export function computeElementPath(element: Element | null, root: Element | null): number[] | null {
	if (!element || !root || !root.contains(element)) return null;
	const path: number[] = [];
	let current: Element | null = element;
	while (current && current !== root) {
		const parent: Element | null = current.parentElement;
		if (!parent) return null;
		path.unshift(Array.prototype.indexOf.call(parent.children, current));
		current = parent;
	}
	return path;
}

export function resolveElementByPath(
	root: Element | null,
	path: readonly number[]
): Element | null {
	if (!root) return null;
	let current: Element | null = root;
	for (const index of path) {
		current = current?.children[index] ?? null;
		if (!current) return null;
	}
	return current;
}

export function shouldShowCompareBefore(
	progress: CompareCommentProgress | null | undefined,
	leftKey: CompareKey
): boolean {
	if (!progress?.compareBeforeKey) return false;
	return progress.currentStep === 4 && leftKey !== progress.compareBeforeKey;
}

export function clampFraction(value: number): number {
	if (!Number.isFinite(value)) return 0.5;
	return Math.min(1, Math.max(0, value));
}

export function computeSpotCoordinates(
	clientX: number,
	clientY: number,
	rect: { left: number; top: number; width: number; height: number }
): { x: number; y: number } {
	const x = rect.width > 0 ? clampFraction((clientX - rect.left) / rect.width) : 0.5;
	const y = rect.height > 0 ? clampFraction((clientY - rect.top) / rect.height) : 0.5;
	return { x, y };
}

export function isVisualReview(value: unknown): value is VisualReview {
	if (!value || typeof value !== 'object') return false;
	const item = value as Record<string, unknown>;
	return (
		typeof item.key === 'string' &&
		item.key.length > 0 &&
		typeof item.id === 'string' &&
		item.id.length > 0 &&
		typeof item.version === 'string' &&
		typeof item.reference === 'string' &&
		typeof item.actual === 'string' &&
		typeof item.diff === 'string'
	);
}

export function reviewPacket(input: unknown): VisualReview[] {
	if (!Array.isArray(input) || !input.length || input.length > 500) throw Error();
	const seen = new Set<string>();
	for (const row of input) {
		if (
			!isVisualReview(row) ||
			!row.build ||
			row.build.previous !== null ||
			!Number.isFinite(row.build.match) ||
			row.build.match < 0 ||
			row.build.match > 100 ||
			!/^([a-f0-9]{64})$/.test(row.key) ||
			!/^(page-|component-AppShell-)/.test(row.id) ||
			row.version !== input[0].version ||
			seen.has(row.id) ||
			![row.reference, row.actual, row.diff].every((s) =>
				/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(s)
			)
		)
			throw Error();
		seen.add(row.id);
	}
	return input;
}

export async function saveReference(row: VisualReview, action: 'approve' | 'reject') {
	const { key, ...candidate } = row;
	const response = await fetch('/api/hub-home?visual-review', {
		method: 'PUT',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ key, candidate, action })
	});
	if (!response.ok) return false;
	const result: unknown = await response.json();
	if (
		!result ||
		typeof result !== 'object' ||
		!('key' in result) ||
		!('action' in result) ||
		!('scope' in result)
	)
		return false;
	return result.key === key && result.action === action && result.scope === 'build-reference';
}

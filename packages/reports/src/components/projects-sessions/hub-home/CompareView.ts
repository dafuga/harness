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

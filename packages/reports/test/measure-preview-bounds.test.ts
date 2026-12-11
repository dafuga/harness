import { afterEach, describe, expect, it, vi } from 'vitest';
import { measurePreviewBounds } from '../tests/e2e/support/component-previews/measurePreviewBounds';
import type { Locator } from '@playwright/test';

type RectInit = { left: number; top: number; right: number; bottom: number };

class FakeDOMRect {
	left: number;
	top: number;
	right: number;
	bottom: number;
	width: number;
	height: number;
	x: number;
	y: number;
	constructor(x = 0, y = 0, width = 0, height = 0) {
		this.x = x;
		this.y = y;
		this.left = x;
		this.top = y;
		this.width = width;
		this.height = height;
		this.right = x + width;
		this.bottom = y + height;
	}
}

interface FakeElement {
	parentElement: FakeElement | null;
	children: FakeElement[];
	rect: RectInit;
	style: Record<string, string>;
	getBoundingClientRect(): FakeDOMRect;
	matches(): boolean;
	querySelectorAll(): FakeElement[];
	querySelector(): FakeElement | null;
}

function makeElement(
	rect: RectInit,
	style: Record<string, string> = {},
	parentElement: FakeElement | null = null
): FakeElement {
	const element: FakeElement = {
		parentElement,
		children: [],
		rect,
		style,
		getBoundingClientRect() {
			return new FakeDOMRect(
				this.rect.left,
				this.rect.top,
				this.rect.right - this.rect.left,
				this.rect.bottom - this.rect.top
			);
		},
		matches: () => false,
		querySelectorAll: () => [],
		querySelector: () => null
	};
	if (parentElement) parentElement.children.push(element);
	return element;
}

describe('measurePreviewBounds', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('clips preview bounds to overflow-clipping ancestors', async () => {
		const clipParent = makeElement(
			{ left: 0, top: 0, right: 200, bottom: 100 },
			{ display: 'block', overflowX: 'hidden', overflowY: 'hidden' }
		);
		const root = makeElement(
			{ left: 10, top: 10, right: 200, bottom: 100 },
			{ display: 'block' },
			clipParent
		);
		makeElement({ left: 10, top: 10, right: 260, bottom: 180 }, { display: 'block' }, root);

		vi.stubGlobal('DOMRect', FakeDOMRect);
		vi.stubGlobal('scrollX', 0);
		vi.stubGlobal('scrollY', 0);
		vi.stubGlobal('getComputedStyle', (el: FakeElement) => ({
			display: el.style.display ?? 'block',
			visibility: el.style.visibility ?? 'visible',
			overflowX: el.style.overflowX ?? 'visible',
			overflowY: el.style.overflowY ?? 'visible'
		}));
		vi.stubGlobal('document', {
			documentElement: { scrollWidth: 800, scrollHeight: 600 }
		});

		const target = {
			evaluate: async <T, A>(fn: (el: Element, arg: A) => T, arg: A) =>
				fn(root as unknown as Element, arg)
		} as unknown as Locator;

		const bounds = await measurePreviewBounds(target, {
			edge: 0,
			cropLightbox: false,
			captureElement: false,
			chatPicker: false,
			includeUsageTooltip: false
		});

		expect(bounds).toEqual({ x: 10, y: 10, width: 190, height: 90 });
	});
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { markersInView } from '../tests/e2e/support/pageBenchmarkMarkers';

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
	attrs: Record<string, string>;
	getBoundingClientRect(): FakeDOMRect;
	getAttribute(name: string): string | null;
}

function makeElement(
	rect: RectInit,
	style: Record<string, string> = {},
	attrs: Record<string, string> = {},
	parentElement: FakeElement | null = null
): FakeElement {
	const element: FakeElement = {
		parentElement,
		children: [],
		rect,
		style,
		attrs,
		getBoundingClientRect() {
			return new FakeDOMRect(
				this.rect.left,
				this.rect.top,
				this.rect.right - this.rect.left,
				this.rect.bottom - this.rect.top
			);
		},
		getAttribute(name: string) {
			return this.attrs[name] ?? null;
		}
	};
	if (parentElement) parentElement.children.push(element);
	return element;
}

describe('markersInView', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('excludes markers clipped completely outside an overflow-hidden ancestor', () => {
		const clipParent = makeElement(
			{ left: 0, top: 0, right: 200, bottom: 100 },
			{ display: 'block', overflowX: 'hidden', overflowY: 'hidden' }
		);
		const visibleMarker = makeElement(
			{ left: 10, top: 10, right: 90, bottom: 60 },
			{ display: 'block', visibility: 'visible', opacity: '1' },
			{ 'data-harness-component': 'VisibleCard' },
			clipParent
		);
		const clippedMarker = makeElement(
			{ left: 10, top: 120, right: 90, bottom: 180 },
			{ display: 'block', visibility: 'visible', opacity: '1' },
			{ 'data-harness-component': 'ClippedCard' },
			clipParent
		);

		vi.stubGlobal('DOMRect', FakeDOMRect);
		vi.stubGlobal('innerWidth', 800);
		vi.stubGlobal('innerHeight', 600);
		vi.stubGlobal('getComputedStyle', (el: FakeElement) => ({
			display: el.style.display ?? 'block',
			visibility: el.style.visibility ?? 'visible',
			opacity: el.style.opacity ?? '1',
			overflowX: el.style.overflowX ?? 'visible',
			overflowY: el.style.overflowY ?? 'visible'
		}));
		vi.stubGlobal('document', {
			querySelectorAll: () => [visibleMarker, clippedMarker]
		});

		expect(markersInView(false)).toEqual(['VisibleCard']);
		expect(markersInView(true)).toEqual(['VisibleCard']);
	});
});

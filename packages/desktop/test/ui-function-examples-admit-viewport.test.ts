import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Page, TestInfo } from '@playwright/test';
import { pictured } from '../tests/e2e/ui-function-examples-fixture';

type RectInit = { left: number; top: number; right: number; bottom: number };

interface FakeElement {
	tagName: string;
	textContent: string;
	outerHTML: string;
	parentElement: FakeElement | null;
	rect: RectInit;
	style: Record<string, string>;
	attrs: Record<string, string>;
	getBoundingClientRect(): RectInit;
	getAttribute(name: string): string | null;
}

function makeElement(
	tagName: string,
	rect: RectInit,
	opts: {
		style?: Record<string, string>;
		attrs?: Record<string, string>;
		parentElement?: FakeElement | null;
	} = {}
): FakeElement {
	const { style = {}, attrs = {}, parentElement = null } = opts;
	return {
		tagName,
		textContent: attrs.class ?? tagName,
		outerHTML: `<${tagName.toLowerCase()} class="${attrs.class ?? ''}">`,
		parentElement,
		rect,
		style,
		attrs,
		getBoundingClientRect() {
			return { ...this.rect };
		},
		getAttribute(name: string) {
			return this.attrs[name] ?? null;
		}
	};
}

describe('admitViewport', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('excludes elements clipped inside an overflow-hidden ancestor from escaped report', async () => {
		const clipParent = makeElement(
			'DIV',
			{ left: 0, top: 0, right: 320, bottom: 200 },
			{
				style: { display: 'block', overflowX: 'hidden', overflowY: 'visible' },
				attrs: { class: 'clip-frame' }
			}
		);
		const clippedChild = makeElement(
			'SPAN',
			{ left: 0, top: 0, right: 640, bottom: 40 },
			{ style: { display: 'block' }, attrs: { class: 'clipped-wide' }, parentElement: clipParent }
		);
		const escapedChild = makeElement(
			'DIV',
			{ left: 0, top: 50, right: 500, bottom: 80 },
			{ style: { display: 'block' }, attrs: { class: 'real-overflow' } }
		);

		vi.stubGlobal('innerWidth', 400);
		vi.stubGlobal('getComputedStyle', (el: FakeElement) => ({
			display: el.style.display ?? 'block',
			overflowX: el.style.overflowX ?? 'visible',
			overflowY: el.style.overflowY ?? 'visible'
		}));
		vi.stubGlobal('document', {
			fonts: { ready: Promise.resolve() },
			images: [],
			documentElement: { scrollWidth: 500 },
			querySelectorAll: () => [clipParent, clippedChild, escapedChild]
		});

		const page = {
			evaluate: async <T>(fn: () => Promise<T> | T) => fn()
		} as unknown as Page;
		const info = { outputDir: '/tmp' } as TestInfo;

		let thrown: Error | undefined;
		try {
			await pictured(page, info, 'clip-check');
		} catch (error) {
			thrown = error as Error;
		}

		expect(thrown?.message).toContain('Document exceeds the selected viewport:');
		const payload = JSON.parse(
			thrown!.message.replace('Document exceeds the selected viewport: ', '')
		) as { escaped: Array<{ classes: string | null; right: number }> };
		expect(payload.escaped.map((item) => item.classes)).toEqual(['real-overflow']);
	});
});

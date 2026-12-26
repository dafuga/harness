import { describe, expect, it } from 'vitest';
import { renderSheet } from '../src/workflows/factory-line/modules/renderSheet';
import type { SheetBrowser } from '../src/workflows/factory-line/modules/renderSheet.types';

function fakeBrowser(failOn?: string) {
	const log: unknown[] = [];
	const browser: SheetBrowser = {
		async newContext(options) {
			log.push(options);
			return {
				async route(url, handler) {
					await handler({ abort: async () => log.push(`abort ${url}`) });
				},
				newPage: async () => ({
					setContent: async (html) => log.push(`content ${html}`),
					async screenshot({ path, fullPage }) {
						if (path === failOn) throw new Error('shot failed');
						log.push(`shot ${path} ${fullPage}`);
					},
					evaluate: async (expression) =>
						expression === 'document.documentElement.scrollWidth'
							? 412
							: [{ tag: 'h1', id: '', className: 'title' }]
				}),
				close: async () => log.push('context closed')
			};
		},
		close: async () => log.push('browser closed')
	};
	return { log, launch: async () => browser };
}

const wide = { width: 1280, height: 900, path: 'wide.png', fullPage: true };
const fixed = { width: 390, height: 844, path: 'phone.png', fullPage: false };
const context = (width: number, height: number) => ({
	viewport: { width, height },
	deviceScaleFactor: 1,
	javaScriptEnabled: false
});

describe('render-sheet', () => {
	it('shoots each size offline with scripts off in one browser', async () => {
		const fake = fakeBrowser();
		const render = renderSheet({ measure: 'none' });
		const result = await render({ launch: fake.launch, html: '<h1>', shots: [wide, fixed] });
		expect(result).toEqual([{ path: 'wide.png' }, { path: 'phone.png' }]);
		expect(fake.log).toEqual([
			context(1280, 900),
			'abort **/*',
			'content <h1>',
			'shot wide.png true',
			'context closed',
			context(390, 844),
			'abort **/*',
			'content <h1>',
			'shot phone.png false',
			'context closed',
			'browser closed'
		]);
	});
	it('measures the scroll width or the visible elements when asked', async () => {
		const request = { launch: fakeBrowser().launch, html: '', shots: [fixed] };
		expect(await renderSheet({ measure: 'scroll-width' })(request)).toEqual([
			{ path: 'phone.png', scrollWidth: 412 }
		]);
		expect(await renderSheet({ measure: 'elements' })(request)).toEqual([
			{ path: 'phone.png', elements: [{ tag: 'h1', id: '', className: 'title' }] }
		]);
	});
	it('closes the context and browser when the second shot fails', async () => {
		const fake = fakeBrowser('phone.png');
		const render = renderSheet({ measure: 'none' });
		const request = { launch: fake.launch, html: '', shots: [wide, fixed] };
		await expect(render(request)).rejects.toThrow('shot failed');
		expect(fake.log.slice(-2)).toEqual(['context closed', 'browser closed']);
		expect(fake.log.filter((entry) => entry === 'context closed')).toHaveLength(2);
	});
	it('refuses unknown settings', () => {
		expect(() => renderSheet({ measure: 'all' as 'none' })).toThrow('Invalid render-sheet');
	});
});

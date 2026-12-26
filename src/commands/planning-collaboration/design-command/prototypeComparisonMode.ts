import type { Page } from '@playwright/test';
import type { ComparisonCapture } from './prototypeComparisonMode.types';
export const DESIGN_MODE_QUERY_PARAM = 'design';
export const DESIGN_MODE_HASH = 'design';

const DESIGN_ONLY_SELECTORS = [
	'button[data-a="dlg:proto"]:not([data-design-only="false"])',
	'[data-design-only]:not([data-design-only="false"])',
	'.made[aria-label="How this page is made"]',
	'.page-contracts',
	'#pvlb',
	'[data-m~="LabelOverlayToggle"]',
	'[data-part="LabelOverlayToggle"]',
	'[data-a="pvlbl"]',
	'button.mut:is([data-a="part:Harness:AppPage"],[data-a="part:Harness:PrototypePage"])'
].join(',\n');

// The approved Hub bundle predates data-design-only. Retain its specific controls
// until the next prototype and the Hub both declare the marker.
export const comparisonCss = `
${DESIGN_ONLY_SELECTORS} {
	display:none !important;
}`;

// Design-only controls are hidden by default in all prototypes and shown only
// when ?design=1 or #design is present (or toggled on by the Hub preview header).
export const prototypeDesignModeCss = `
:root:not([data-design-mode="1"]) :is(${DESIGN_ONLY_SELECTORS.replaceAll('\n', '')}){display:none!important}`;

export const staticDesignModeStyle = `:root:not(:has(#design:target)) :is(${DESIGN_ONLY_SELECTORS}) {display:none!important}`;

export const prototypeDesignModeScript = `(()=>{const r=document.documentElement;const sync=()=>{if(r.dataset.designModeHost==='1'){r.dataset.designMode='1';return}const on=new URLSearchParams(location.search).get('design')==='1'||/(?:^|#|&)design(?:=1|$|&|\\/)/i.test(location.hash);if(on)r.dataset.designMode='1';else delete r.dataset.designMode};sync();addEventListener('hashchange',sync)})();`;

export function isDesignModeUrl(search: string, hash: string): boolean {
	return (
		new URLSearchParams(search).get(DESIGN_MODE_QUERY_PARAM) === '1' ||
		/(?:^|#|&)design(?:=1|$|&|\/)/i.test(hash)
	);
}

// Preserve the viewport coordinates of shell controls. Transparent pixels
// outside their bounds belong to the page and carry no layout evidence.
export async function layoutCrop(page: Page, route: string) {
	const { PNG } = await import('pngjs');
	const phone = page.viewportSize()!.width < 800;
	const selectors =
		route === 'signin'
			? ['.gate .logo, .gate svg']
			: [
					phone
						? '.ptop, .hs-page-head'
						: '#main .page .head, .hs-page-head, .hs-content :is(.head, .oh-heading, .hx-head, [data-part="SchedulesPage"] .compact-head)',
					phone ? '.ptabs, .hs-tabbar' : '#side, .hs-sidebar',
					'#dock .bell, .oh-actions [aria-label^="Notifications"]',
					'#dock .fab, .oh-actions .chat'
				];
	const boxes = await page.evaluate(
		(list) =>
			list.map((selector) => {
				const rect = Array.from(globalThis.document.querySelectorAll(selector))
					.filter((e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
					.map((e) => e.getBoundingClientRect())
					.find(
						(b) =>
							b.width > 1 &&
							b.height > 1 &&
							b.right > 0 &&
							b.bottom > 0 &&
							b.left < globalThis.innerWidth &&
							b.top < globalThis.innerHeight
					);
				if (!rect) return null;
				const x = Math.max(0, Math.floor(rect.x)),
					y = Math.max(0, Math.floor(rect.y));
				return {
					x,
					y,
					w: Math.min(globalThis.innerWidth, Math.ceil(rect.right)) - x,
					h: Math.min(globalThis.innerHeight, Math.ceil(rect.bottom)) - y
				};
			}),
		selectors
	);
	const frame = await page.screenshot({ animations: 'disabled', caret: 'hide' });
	const source = PNG.sync.read(frame);
	const { width, height } = source;
	const result = new PNG({ width, height });
	result.data.fill(0);
	for (const [i, b] of boxes.entries()) {
		if (!b) throw Error('Missing AppShell region on ' + route + ': ' + selectors[i]);
		PNG.bitblt(source, result, b.x, b.y, b.w, b.h, b.x, b.y);
	}
	return { bytes: PNG.sync.write(result), width, height, frame };
}

// One pool and revision per Playwright runner. Never hold a completed frame for a later run.
export function pageFrames() {
	const layouts = new Map<string, Promise<ComparisonCapture>>();
	return async (
		shot: { kind: string; part: string; state: string; route: string; viewport: string },
		capture: () => Promise<ComparisonCapture>
	) => {
		const layout = shot.part === 'AppShell';
		const state = layout ? shot.state.slice(shot.route.length + 1) : shot.state;
		const key = JSON.stringify([shot.route, state, shot.viewport]);
		if (layout) {
			const pending = capture();
			layouts.set(key, pending);
			try {
				return (await pending).image;
			} finally {
				if (layouts.get(key) === pending) layouts.delete(key);
			}
		}
		if (shot.kind === 'page') {
			const active = layouts.get(key);
			if (active) {
				layouts.delete(key);
				const frame = await active.then(
					(r) => r.frame,
					() => undefined
				);
				if (frame) return frame;
			}
		}
		return (await capture()).image;
	};
}

import type { Page } from '@playwright/test';
import type {
	EyeReviewExpectation,
	FixedOverlayCoverRecord,
	RenderedDomSnapshot,
	TopbarControlOverlapRecord
} from './factoryRunUiEyeChecks.types';

async function measureAtCurrentViewport(page: Page, part: string): Promise<{
	fixedOverlayCovers: FixedOverlayCoverRecord[];
	topbarControlOverlaps: TopbarControlOverlapRecord[];
}> {
	return page.evaluate((partName) => {
		const vw = window.innerWidth;
		const vh = window.innerHeight;
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 1 && r.height > 1;
		};
		const labelOf = (el: Element) => {
			const aria = el.getAttribute('aria-label')?.trim();
			const txt = ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
			const id = el.id ? `#${el.id}` : '';
			const raw = txt || aria || `${el.tagName.toLowerCase()}${id}`;
			return raw.slice(0, 48);
		};
		const overlapPx = (a: DOMRect, b: DOMRect) => {
			const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
			const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
			return ox > 1 && oy > 1 ? Math.round(Math.min(ox, oy)) : 0;
		};

		// 1. Topbar sibling control box overlaps (catches e.g. Personal + icon-only Feedback overlapping at 320px).
		const topbarControlOverlaps: TopbarControlOverlapRecord[] = [];
		const topbar = document.querySelector('header, .topbar');
		if (topbar && vis(topbar)) {
			const barControls = Array.from(topbar.querySelectorAll('button, a')).filter(vis);
			for (let i = 0; i < barControls.length && topbarControlOverlaps.length < 4; i += 1) {
				const a = barControls[i];
				const ra = a.getBoundingClientRect();
				for (let j = i + 1; j < barControls.length && topbarControlOverlaps.length < 4; j += 1) {
					const b = barControls[j];
					if (a.contains(b) || b.contains(a)) continue;
					const px = overlapPx(ra, b.getBoundingClientRect());
					if (px > 0) {
						topbarControlOverlaps.push({ a: labelOf(a), b: labelOf(b), overlapPx: px, viewportWidth: vw });
					}
				}
			}
		}

		// 2. Fixed/floating bottom buttons covering end-of-page interactive controls even after scrolling to the bottom.
		const fixedOverlayCovers: FixedOverlayCoverRecord[] = [];
		const overlays = Array.from(document.querySelectorAll('button, a, [role="button"]')).filter((el) => {
			if (!vis(el)) return false;
			if (el.closest('header, .topbar, nav.tabbar, .tabbar')) return false;
			const cs = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			const isFixedBtn = cs.position === 'fixed';
			const isFloatingBottomBtn =
				cs.position === 'absolute' &&
				r.bottom > vh * 0.5 &&
				(el.id === 'chief-btn' || el.matches('.chief-btn, .dock-btn, [data-floating-button]'));
			return isFixedBtn || isFloatingBottomBtn;
		});

		if (overlays.length > 0) {
			const scroller =
				(document.querySelector('main.content, .hub-shell .content, [data-page-slot]') as HTMLElement | null) ??
				(document.scrollingElement as HTMLElement | null);
			const prevTop = scroller ? scroller.scrollTop : 0;
			try {
				if (scroller && scroller.scrollHeight > scroller.clientHeight) {
					scroller.scrollTop = scroller.scrollHeight;
				}
				const contentRoot =
					(document.querySelector('main, [data-page-slot]') as HTMLElement | null) ?? root;
				const controls = Array.from(
					contentRoot.querySelectorAll('button, a, input, textarea, select, [role="button"]')
				).filter((el) => vis(el) && !el.closest('header, .topbar, nav.tabbar, .tabbar'));

				for (const ov of overlays) {
					const ro = ov.getBoundingClientRect();
					for (const ctrl of controls) {
						if (ov === ctrl || ov.contains(ctrl) || ctrl.contains(ov)) continue;
						const px = overlapPx(ro, ctrl.getBoundingClientRect());
						if (px > 0 && fixedOverlayCovers.length < 4) {
							fixedOverlayCovers.push({
								overlay: labelOf(ov),
								control: labelOf(ctrl),
								overlapPx: px,
								viewportWidth: vw
							});
						}
					}
				}
			} finally {
				if (scroller) scroller.scrollTop = prevTop;
			}
		}

		return { fixedOverlayCovers, topbarControlOverlaps };
	}, part);
}

/**
 * Collect fixed/floating button coverage of bottom controls (at max scroll) and topbar control overlaps.
 * On phone viewports (<=420px, e.g. 390px), also measures at 320px and restores the original viewport.
 */
export async function collectFixedOverlayAndTopbarMetrics(page: Page, part: string): Promise<{
	fixedOverlayCovers: FixedOverlayCoverRecord[];
	topbarControlOverlaps: TopbarControlOverlapRecord[];
}> {
	const first = await measureAtCurrentViewport(page, part);
	const vp = typeof page.viewportSize === 'function' ? page.viewportSize() : null;
	if (!vp || vp.width > 420 || vp.width === 320 || typeof page.setViewportSize !== 'function') return first;
	try {
		await page.setViewportSize({ width: 320, height: vp.height });
		const narrow = await measureAtCurrentViewport(page, part);
		return {
			fixedOverlayCovers: [...first.fixedOverlayCovers, ...narrow.fixedOverlayCovers].slice(0, 6),
			topbarControlOverlaps: [...first.topbarControlOverlaps, ...narrow.topbarControlOverlaps].slice(0, 6)
		};
	} finally {
		await page.setViewportSize(vp);
	}
}

/** Audit fixed/floating button coverage of page controls and topbar control box overlaps at 320px/390px+. */
export function auditFixedOverlayAndTopbarIssues(
	snap: RenderedDomSnapshot,
	_spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const issues: string[] = [];
	for (const cov of snap.fixedOverlayCovers ?? []) {
		issues.push(
			`Fixed/floating button "${cov.overlay}" covers control "${cov.control}" by ${cov.overlapPx}px at ${cov.viewportWidth}px (${vp}) even after scrolling to the bottom; add >=112px bottom scroll clearance in main.content so the end of the page scrolls past the button`
		);
	}
	for (const ov of snap.topbarControlOverlaps ?? []) {
		issues.push(
			`Topbar controls "${ov.a}" and "${ov.b}" overlap by ${ov.overlapPx}px at ${ov.viewportWidth}px (${vp}); tighten narrow-viewport padding/gaps so topbar controls never overlap at 320px or 390px`
		);
	}
	return issues;
}

import type { Page } from '@playwright/test';
import type {
	EyeReviewExpectation,
	HiddenScrollAreaRecord,
	RenderedDomSnapshot,
	UndersizedPhoneButtonRecord,
	VerticallyClippedBlockRecord
} from './factoryRunUiEyeChecks.types';
import { isVisuallyHiddenSrOnly } from './factoryRunUiEyeDomBase';

type BoxClipMeta = { pos: string; cw: number; ch: number; ox: string; oy: string };

type RawScrollCandidate = {
	el: string;
	scrollH: number;
	clientH: number;
	hostHintPresent: boolean;
	meta: BoxClipMeta;
	items: Array<{ belowFold: boolean; text: string; meta: BoxClipMeta }>;
};

type RawClipCandidate = VerticallyClippedBlockRecord & { meta: BoxClipMeta };

export interface ScrollAndBlockClipRaw {
	scrollCandidates: readonly RawScrollCandidate[];
	clipCandidates: readonly RawClipCandidate[];
	undersizedPhoneButtons: UndersizedPhoneButtonRecord[];
}

/** Filter raw scroll & vertical-clip candidates using the shared `isVisuallyHiddenSrOnly` exemption. */
export function filterScrollAndBlockClipCandidates(raw: ScrollAndBlockClipRaw): {
	hiddenScrollAreas: HiddenScrollAreaRecord[];
	verticallyClippedBlocks: VerticallyClippedBlockRecord[];
	undersizedPhoneButtons: UndersizedPhoneButtonRecord[];
} {
	const rec = raw as unknown as Record<string, unknown> | null | undefined;
	if (
		!rec ||
		typeof rec !== 'object' ||
		!Array.isArray(rec.scrollCandidates) ||
		!Array.isArray(rec.clipCandidates) ||
		!Array.isArray(rec.undersizedPhoneButtons)
	) {
		throw new Error(
			'Invalid scroll/clip DOM collector payload: expected { scrollCandidates, clipCandidates, undersizedPhoneButtons } arrays'
		);
	}
	const hiddenScrollAreas: HiddenScrollAreaRecord[] = [];
	for (const sc of raw.scrollCandidates) {
		if (isVisuallyHiddenSrOnly(sc.meta) || sc.hostHintPresent) continue;
		const visibleItems = sc.items.filter((i: { belowFold: boolean; text: string; meta: BoxClipMeta }) => !isVisuallyHiddenSrOnly(i.meta));
		const hiddenItems = visibleItems.filter((i: { belowFold: boolean; text: string; meta: BoxClipMeta }) => i.belowFold);
		if (hiddenItems.length > 0 && hiddenScrollAreas.length < 5) {
			hiddenScrollAreas.push({
				el: sc.el,
				hiddenCount: hiddenItems.length,
				totalCount: visibleItems.length,
				scrollH: sc.scrollH,
				clientH: sc.clientH,
				sampleText: hiddenItems[0].text.slice(0, 48)
			});
		}
	}
	const verticallyClippedBlocks: VerticallyClippedBlockRecord[] = [];
	for (const blk of raw.clipCandidates) {
		if (isVisuallyHiddenSrOnly(blk.meta)) continue;
		if (verticallyClippedBlocks.length < 5) {
			verticallyClippedBlocks.push({
				el: blk.el,
				text: blk.text,
				scrollH: blk.scrollH,
				clientH: blk.clientH
			});
		}
	}
	return { hiddenScrollAreas, verticallyClippedBlocks, undersizedPhoneButtons: raw.undersizedPhoneButtons };
}

/** Collect scrollable containers hiding items below the fold without a visible hint, blocks clipping text vertically, and undersized phone buttons (<44px). */
export async function collectScrollAndBlockClipMetrics(page: Page, part: string): Promise<{
	hiddenScrollAreas: HiddenScrollAreaRecord[];
	verticallyClippedBlocks: VerticallyClippedBlockRecord[];
	undersizedPhoneButtons: UndersizedPhoneButtonRecord[];
}> {
	const raw = await page.evaluate((partName) => {
		const root =
			(document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null) ??
			(document.querySelector('[data-page-slot]') as HTMLElement | null) ??
			document.body;
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const tagOf = (el: Element) => {
			const cls = typeof (el as HTMLElement).className === 'string' ? (el as HTMLElement).className.trim().split(/\s+/)[0] : '';
			return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const metaOf = (el: HTMLElement): BoxClipMeta => {
			const c = getComputedStyle(el);
			return { pos: c.position, cw: el.clientWidth, ch: el.clientHeight, ox: c.overflowX, oy: c.overflowY };
		};

		const scrollCandidates: RawScrollCandidate[] = [];
		const clipCandidates: RawClipCandidate[] = [];
		const undersizedPhoneButtons: UndersizedPhoneButtonRecord[] = [];
		const isPhone = window.innerWidth <= 480;

		for (const el of Array.from(root.querySelectorAll('*')) as HTMLElement[]) {
			if (el === root || el === document.body || !vis(el)) continue;
			const cs = getComputedStyle(el);
			const oy = cs.overflowY;

			if (isPhone && (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button')) {
				const r = el.getBoundingClientRect();
				const labelText = txt(el);
				const aria = el.getAttribute('aria-label')?.trim() ?? '';
				const isIcon = labelText.length <= 2;
				if (isIcon && (r.height < 43.5 || r.width < 43.5) && undersizedPhoneButtons.length < 8) {
					undersizedPhoneButtons.push({
						el: tagOf(el),
						label: (labelText || aria || '(button)').slice(0, 32),
						width: Math.round(r.width),
						height: Math.round(r.height),
						isIcon
					});
				}
			}

			if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 12 && el.clientHeight > 40) {
				const cr = el.getBoundingClientRect();
				const host = el.parentElement ?? el;
				const hintEl = host.querySelector('[data-scroll-hint], [class*="scroll-hint"]');
				const hostHintPresent =
					Boolean(hintEl && vis(hintEl)) ||
					/\b(?:scroll for|more below|show more|\d+ more)\b/i.test(txt(host));
				const items = Array.from(el.querySelectorAll('button, a, article, li, [data-run], [data-event], [role="listitem"]'))
					.filter((item) => item !== el && item.getBoundingClientRect().height > 4 && txt(item).length > 0)
					.map((item) => ({
						belowFold: item.getBoundingClientRect().bottom > cr.bottom + 4,
						text: txt(item).slice(0, 48),
						meta: metaOf(item as HTMLElement)
					}));
				scrollCandidates.push({
					el: tagOf(el),
					scrollH: Math.round(el.scrollHeight),
					clientH: Math.round(el.clientHeight),
					hostHintPresent,
					meta: metaOf(el),
					items
				});
				continue;
			}

			if ((oy === 'hidden' || oy === 'clip') && el.clientHeight > 0 && el.clientHeight < 200) {
				if (cs.whiteSpace === 'nowrap' && cs.textOverflow === 'ellipsis') continue;
				if (el.scrollHeight > el.clientHeight + 3) {
					const text = txt(el);
					if (text.length >= 3) {
						clipCandidates.push({
							el: tagOf(el),
							text: text.slice(0, 60),
							scrollH: Math.round(el.scrollHeight),
							clientH: Math.round(el.clientHeight),
							meta: metaOf(el)
						});
					}
				}
			}
		}
		return { scrollCandidates, clipCandidates, undersizedPhoneButtons };
	}, part);
	return filterScrollAndBlockClipCandidates(raw);
}

/** Audit hidden scroll-area content, vertically clipped text blocks, and undersized phone buttons (<44px). */
export function auditScrollAndBlockClipIssues(
	snap: RenderedDomSnapshot,
	_spec: EyeReviewExpectation | undefined,
	vp: string
): string[] {
	const issues: string[] = [];
	for (const area of snap.hiddenScrollAreas ?? []) {
		const sample = area.sampleText ? ` (e.g. "${area.sampleText}")` : '';
		issues.push(
			`Content hidden in scroll area <${area.el}> at ${vp}: ${area.hiddenCount} of ${area.totalCount} items sit below the fold${sample} (${area.clientH}px visible of ${area.scrollH}px) without a visible scroll hint; show the active range without clipping or add a visible scroll/more hint`
		);
	}
	for (const blk of snap.verticallyClippedBlocks ?? []) {
		issues.push(
			`Text cut off vertically in <${blk.el}> at ${vp} ("${blk.text.slice(0, 48)}"): content height ${blk.scrollH}px exceeds box height ${blk.clientH}px; increase block min-height or row height so all text fits`
		);
	}
	if (snap.viewport.width <= 480) {
		for (const btn of snap.undersizedPhoneButtons ?? []) {
			const need = btn.isIcon ? '44x44px' : '44px high';
			issues.push(
				`Phone button too small on <${btn.el}> at ${vp} ("${btn.label}", ${btn.width}x${btn.height}px): interactive buttons must be at least ${need} on phone`
			);
		}
	}
	return issues;
}

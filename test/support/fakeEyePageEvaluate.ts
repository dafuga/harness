import type { RenderedDomSnapshot } from '../../src/commands/development-tooling/factory-command/factoryRunUiEyeChecks.types';
import type { ScrollAndBlockClipRaw } from '../../src/commands/development-tooling/factory-command/factoryRunUiEyeScrollClip';

export interface FakeEyeEvaluateOptions {
	viewport: () => { width: number; height: number };
	rootText?: () => string;
	rootHeight?: number;
	h1s?: (partName: string) => RenderedDomSnapshot['h1s'];
	shell?: (arg: { shell?: boolean }) => boolean;
}

const EMPTY_SCROLL_CLIP: ScrollAndBlockClipRaw = {
	scrollCandidates: [],
	clipCandidates: [],
	undersizedPhoneButtons: []
};

/**
 * Shared fake Playwright `page.evaluate` responder for unit tests that stub DOM eye-check collectors.
 * Covers every object-returning collector in `factoryRunUiEye*.ts` (typed against collector contracts)
 * and defaults array-returning collectors to `[]`.
 */
export function fakeEyePageEvaluate(
	fn: unknown,
	arg: unknown,
	opts: FakeEyeEvaluateOptions
): unknown {
	if (arg && typeof arg === 'object' && 'partName' in arg) {
		const typed = arg as { partName?: string; shell?: boolean };
		const vp = opts.viewport();
		const partName = String(typed.partName ?? '');
		const rh = opts.rootHeight ?? 80;
		const snapshot: RenderedDomSnapshot = {
			isShell: opts.shell ? opts.shell(typed) : Boolean(typed.shell),
			viewport: vp,
			rootText: opts.rootText ? opts.rootText() : 'Example',
			rootRect: { left: 0, top: 0, right: vp.width, bottom: rh, width: vp.width, height: rh },
			firstContentTop: 0,
			h1s: opts.h1s ? opts.h1s(partName) : [],
			headings: [],
			cards: [],
			looseIconsOrButtons: 0,
			clippedTexts: [],
			countLabels: [],
			visibleItemCount: 1,
			sectionTexts: []
		};
		return snapshot;
	}
	if (typeof fn === 'function') {
		const src = String(fn);
		if (src.includes('scrollCandidates')) return EMPTY_SCROLL_CLIP;
		if (src.includes('fixedOverlayCovers')) return { fixedOverlayCovers: [], topbarControlOverlaps: [] };
		if (src.includes('clippedCandidates')) {
			return {
				looseIconsOrButtons: 0,
				clippedCandidates: [],
				countCandidates: [],
				visibleItemCount: 1,
				sectionTexts: [],
				visibleNavItems: [],
				visibleButtons: [],
				activeNavItems: []
			};
		}
		if (src.includes('optCandidates')) {
			return { optCandidates: [], links: [], bodyFontFamily: '', tokenVals: [] };
		}
		if (src.includes('firstVisibleTopGap')) {
			return { h1Rect: null, firstContentRect: null, firstVisibleTopGap: 0 };
		}
		if (src.includes('headingBottom')) return { headingBottom: null, below: [] };
		if (src.includes('preRects')) return { preRects: [], h1Top: null, h1Box: null, glyphRects: [] };
		if (src.includes('roundedCandidates')) return { roundedCandidates: [], cLeft: 0, cRight: 0, blocks: [] };
		if (src.includes('statusLabelLeaves')) {
			return { tables: [], inlineNodes: [], cards: [], statusLabelLeaves: [], placeholderTextLeaves: [] };
		}
		if (src.includes('busyNodes')) return { busyNodes: [], groups: [] };
		if (src.includes('trackLeft')) return null;
	}
	return [];
}

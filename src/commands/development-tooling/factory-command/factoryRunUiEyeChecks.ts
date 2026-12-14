// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';
import {
	auditPageStateAndSpacingIssues,
	auditStressOverflowIssues,
	buildCardStressProps
} from './factoryRunUiEyeStress';
import {
	auditMediaAndStyleIssues,
	auditTextAndDataIssues,
	extractDesignSections
} from './factoryRunUiEyeText';
import {
	auditCroppedImagesIssues,
	collectCroppedImagesMetrics
} from './factoryRunUiEyeCroppedImg';
import {
	auditCalendarGeometryIssues,
	collectCalendarGeometryMetrics
} from './factoryRunUiEyeCalendar';
import {
	auditScrollAndBlockClipIssues,
	collectScrollAndBlockClipMetrics
} from './factoryRunUiEyeScrollClip';
import {
	auditFixedOverlayAndTopbarIssues,
	collectFixedOverlayAndTopbarMetrics
} from './factoryRunUiEyeFixedOverlap';
import {
	auditPlaceholderTextIssues,
	auditRawStatusLabelIssues
} from './factoryRunUiEyeRawStatus';
import {
	cardAndControlIssues,
	countAndGapIssues,
	headingAlignmentIssues,
	headingIssues,
	navigationAndButtonIssues,
	rowAndListAlignmentIssues,
	sectionIssues
} from './factoryRunUiEyeLayout';
import {
	collectBaseDomMetrics,
	collectStyleAndHrefMetrics
} from './factoryRunUiEyeDomBase';
import { collectCardMetrics } from './factoryRunUiEyeDomCards';
import { collectHeadingAndGapMetrics } from './factoryRunUiEyeDomLayout';
import { collectOverlapAndWrapMetrics } from './factoryRunUiEyeDomOverlap';
import {
	collectBrokenImagesMetrics,
	collectContrastMetrics,
	collectRoundedAndMarginMetrics
} from './factoryRunUiEyeDomMedia';
import { collectTableAndStatusMetrics } from './factoryRunUiEyeDomTables';
import { collectPunctAndWrapSepMetrics } from './factoryRunUiEyeDomPunct';
import { collectFlexBlankAndDialogHintMetrics, judgeLayoutHints } from './factoryRunUiEyeDomFlex';
import { collectJudgeExtraHintMetrics } from './factoryRunUiEyeDomHints';
import { collectRowAndListAlignmentMetrics } from './factoryRunUiEyeDomRows';
import {
	collectBusyAndSiblingGapMetrics,
	collectGluedAndLeakMetrics
} from './factoryRunUiEyeDomText';

export type { EyeBox, EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';
export { auditStressOverflowIssues, buildCardStressProps, extractDesignSections, judgeLayoutHints };

/** Deterministic hard DOM eye-review checks for pages and shell. */
export function auditRenderedDomIssues(
	snap: RenderedDomSnapshot,
	spec?: EyeReviewExpectation
): string[] {
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	return [
		...auditPageStateAndSpacingIssues(snap, spec, vp),
		...headingIssues(snap, spec),
		...cardAndControlIssues(snap),
		...auditTextAndDataIssues(snap, spec, vp),
		...auditRawStatusLabelIssues(snap, spec, vp),
		...auditPlaceholderTextIssues(snap, vp),
		...auditCroppedImagesIssues(snap, vp),
		...auditMediaAndStyleIssues(snap, vp),
		...countAndGapIssues(snap, spec),
		...sectionIssues(snap, spec),
		...headingAlignmentIssues(snap, spec),
		...navigationAndButtonIssues(snap, spec),
		...rowAndListAlignmentIssues(snap),
		...auditCalendarGeometryIssues(snap, spec, vp),
		...auditScrollAndBlockClipIssues(snap, spec, vp),
		...auditFixedOverlayAndTopbarIssues(snap, spec, vp)
	];
}

/** Collect a structured DOM snapshot inside Playwright for hard eye-review checks. */
export async function collectRenderedDomSnapshot(
	page: Page,
	part: string,
	isShell: boolean
): Promise<RenderedDomSnapshot> {
	const [base, cards, styleHrefs, headingGaps, overlapWrap, contrast, images, croppedImgs, roundedMargins, gluedLeaks, busyGaps, tableStatus, punctWrap, flexDialog, extraHints, rowAlign, calGeom, scrollClip] =
		await Promise.all([
			collectBaseDomMetrics(page, part, isShell),
			collectCardMetrics(page, part),
			collectStyleAndHrefMetrics(page, part),
			collectHeadingAndGapMetrics(page, part, isShell),
			collectOverlapAndWrapMetrics(page, part),
			collectContrastMetrics(page, part),
			collectBrokenImagesMetrics(page, part),
			collectCroppedImagesMetrics(page, part),
			collectRoundedAndMarginMetrics(page, part, isShell),
			collectGluedAndLeakMetrics(page, part),
			collectBusyAndSiblingGapMetrics(page, part),
			collectTableAndStatusMetrics(page, part),
			collectPunctAndWrapSepMetrics(page, part),
			collectFlexBlankAndDialogHintMetrics(page, part),
			collectJudgeExtraHintMetrics(page, part),
			collectRowAndListAlignmentMetrics(page, part),
			collectCalendarGeometryMetrics(page, part),
			collectScrollAndBlockClipMetrics(page, part)
		]);
	// Run sequentially after Promise.all because this scrolls to bottom and probes 320px on phone viewports.
	const fixedOverlap = await collectFixedOverlayAndTopbarMetrics(page, part);
	return {
		isShell,
		...base,
		...cards,
		...styleHrefs,
		...headingGaps,
		overlappingTexts: overlapWrap.overlappingTexts,
		narrowWrappedTexts: overlapWrap.narrowWrappedTexts,
		clippedTexts: [...base.clippedTexts, ...overlapWrap.extraClippedTexts],
		...contrast,
		...images,
		...croppedImgs,
		...roundedMargins,
		...gluedLeaks,
		...busyGaps,
		...tableStatus,
		...punctWrap,
		...flexDialog,
		...extraHints,
		...rowAlign,
		...calGeom,
		...scrollClip,
		...fixedOverlap
	};
}

/** Verify a shared component fills its parent (left & width within 2px, no overflow) across block, flex-center, and grid-center parents. */
export async function verifySharedComponentParents(page: Page, part: string): Promise<string[]> {
	return page.evaluate((partName) => {
		const el = document.querySelector(`[data-part="${CSS.escape(partName)}"]`) as HTMLElement | null;
		if (!el || !el.parentNode) return [];
		const parent = el.parentNode;
		const nextSibling = el.nextSibling;
		const wrapper = document.createElement('div');
		parent.insertBefore(wrapper, el);
		wrapper.appendChild(el);
		const modes: Array<[string, string]> = [
			['block', 'display:block;width:100%;box-sizing:border-box;margin:0;padding:0'],
			['flex-center', 'display:flex;flex-direction:column;align-items:center;width:100%;box-sizing:border-box;margin:0;padding:0'],
			['grid-center', 'display:grid;justify-items:center;width:100%;box-sizing:border-box;margin:0;padding:0']
		];
		const issues: string[] = [];
		try {
			for (const [name, style] of modes) {
				wrapper.setAttribute('style', style);
				const pr = wrapper.getBoundingClientRect();
				const cr = el.getBoundingClientRect();
				if (Math.abs(cr.left - pr.left) > 2 || Math.abs(cr.width - pr.width) > 2) {
					issues.push(
						`Shared component "${partName}" fails ${name} parent fill (child left=${Math.round(cr.left)}px width=${Math.round(cr.width)}px vs parent left=${Math.round(pr.left)}px width=${Math.round(pr.width)}px; set width:100% with no auto margin or max-width)`
					);
				} else if (el.scrollWidth > pr.width + 2) {
					issues.push(
						`Shared component "${partName}" overflows ${name} parent (${Math.round(el.scrollWidth)}px > ${Math.round(pr.width)}px)`
					);
				}
			}
		} finally {
			parent.insertBefore(el, nextSibling);
			wrapper.remove();
		}
		return issues;
	}, part);
}

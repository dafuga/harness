import type { EyeReviewExpectation, RenderedDomSnapshot } from './factoryRunUiEyeChecks.types';
import { normEyeLow, normEyeText } from './factoryRunUiEyeText';

export function headingIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || spec?.componentKind === 'shell') return [];
	if (spec?.componentKind === 'card') {
		return snap.h1s.length > 0
			? [
					`Non-page component must not render <h1> (found ${snap.h1s.length}, including hidden ones); use <h2> or <h3> for card titles`
				]
			: [];
	}
	const visibleH1s = snap.h1s.filter((h) => h.visible && normEyeText(h.text).length > 0);
	if (!visibleH1s.length) return ['Missing <h1> with page title'];
	const issues: string[] = [];
	const firstText = normEyeText(visibleH1s[0].text);
	const title = normEyeLow(firstText);
	if (spec?.expectedTitle && !title.includes(normEyeLow(spec.expectedTitle))) {
		issues.push(`Visible <h1> ("${firstText}") does not match expected title "${spec.expectedTitle}"`);
	}
	const dupH1 = visibleH1s.length > 1 && visibleH1s.some((h, i) => i > 0 && normEyeLow(h.text) === title);
	const dupAny = snap.headings.filter((h) => h.visible && normEyeLow(h.text) === title).length > 1;
	if (dupH1 || dupAny) issues.push(`Duplicate page title "${firstText}" shown twice`);
	return issues;
}

export function cardAndControlIssues(snap: RenderedDomSnapshot): string[] {
	const issues: string[] = [];
	for (const card of snap.cards) {
		const title = normEyeText(card.titleText);
		if (!title) {
			issues.push('Rendered card without a title');
			break;
		}
		if (/^no screenshot yet$/i.test(title)) {
			issues.push(`Placeholder "${title}" used as card title`);
			break;
		}
	}
	const overflowCard = snap.cards.find((c) => c.outsideControls.length > 0);
	if (overflowCard) {
		issues.push(`Content or controls overflow/clip outside card (${overflowCard.outsideControls.slice(0, 3).join(', ')})`);
	}
	if (!snap.isShell && snap.cards.length > 0 && snap.looseIconsOrButtons > 0) {
		issues.push(`Found ${snap.looseIconsOrButtons} loose icons or buttons outside their card`);
	}
	return issues;
}

export function countAndGapIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || spec?.componentKind === 'shell') return [];
	if (spec?.componentKind === 'heading') {
		return snap.viewport.height > 0 && snap.rootRect.height > snap.viewport.height * 0.6
			? [
					`Heading component stretched to viewport height (${Math.round(snap.rootRect.height)}px in ${snap.viewport.height}px viewport); size to content only`
				]
			: [];
	}
	const issues: string[] = [];
	const mismatch = snap.countLabels.find((e) => e.count > 0 && snap.visibleItemCount !== e.count);
	if (mismatch) {
		issues.push(`Count mismatch: "${mismatch.text}" indicates ${mismatch.count} items but ${snap.visibleItemCount} are visible`);
	}
	if (snap.firstContentTop !== null && snap.firstContentTop - snap.rootRect.top > 180) {
		const gap = Math.round(snap.firstContentTop - snap.rootRect.top);
		issues.push(`Large empty gap / layout shift (${gap}px) above main page content`);
	}
	return issues;
}

export function sectionIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (snap.isShell || !spec?.expectedSections.length) return [];
	const omitted = new Set((spec.omitted ?? []).map(normEyeLow));
	const present = snap.sectionTexts.map(normEyeLow);
	const rootLow = normEyeLow(snap.rootText);
	const missing = spec.expectedSections.filter((sec) => {
		const key = normEyeLow(sec);
		return !omitted.has(key) && !present.some((t) => t.includes(key)) && !rootLow.includes(key);
	});
	return missing.length ? [`Missing design sections: ${missing.slice(0, 6).join(', ')}`] : [];
}

function flushRootIssues(snap: RenderedDomSnapshot, vp: string): string[] {
	if (!snap.rootBoxStyle) return [];
	const issues: string[] = [];
	const { paddingTop, marginTop, verticallyCentered } = snap.rootBoxStyle;
	if (paddingTop > 4 || marginTop > 4) {
		issues.push(
			`Page root adds outer top spacing (padding-top=${paddingTop}px, margin-top=${marginTop}px); set padding:0 and margin:0 on the page root so the layout owns spacing`
		);
	}
	if (verticallyCentered) {
		issues.push(
			'Page root vertically centers content (justify-content: center); align page content to flex-start so the title starts at the top'
		);
	}
	if (snap.firstVisibleTopGap != null && snap.firstVisibleTopGap > 32) {
		issues.push(
			`First visible element starts too far below page root at ${vp} (${snap.firstVisibleTopGap}px > 32px); remove margin-top: auto or outer top spacing so content starts at the top`
		);
	}
	if (snap.maxPreH1Gap !== undefined && snap.maxPreH1Gap > 32) {
		issues.push(`Excessive vertical gap between elements above <h1> at ${vp} (${snap.maxPreH1Gap}px > 32px)`);
	}
	return issues;
}

export function headingAlignmentIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	const kind = spec?.componentKind;
	if (snap.isShell || kind === 'shell' || kind === 'heading' || kind === 'card') return [];
	const issues: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	if (snap.h1Rect && snap.firstContentRect) {
		const headingLeft = typeof snap.headingRowLeft === 'number' ? snap.headingRowLeft : snap.h1Rect.left;
		const diffLeft = Math.abs(headingLeft - snap.firstContentRect.left);
		if (diffLeft > 2) {
			const label = typeof snap.headingRowLeft === 'number' ? 'heading row left' : '<h1> left';
			issues.push(
				`Heading alignment mismatch at ${vp}: ${label} (${Math.round(headingLeft)}px) differs from first card/list left (${Math.round(snap.firstContentRect.left)}px) by ${Math.round(diffLeft)}px (must match within 2px)`
			);
		}
	}
	if (snap.h1OverlapElement) {
		issues.push(
			`Heading <h1> glyphs overlapped or clipped by ${snap.h1OverlapElement} at ${vp}; add vertical spacing so nothing touches or covers the heading`
		);
	}
	if (snap.titleToContentGap != null && snap.titleToContentGap < 16) {
		issues.push(
			`Title block touches content below at ${vp} (gap=${snap.titleToContentGap}px < 16px); add at least 16px vertical spacing between the heading block and the first content below it`
		);
	}
	if (snap.viewport.width <= 640 && snap.firstVisibleTopGap != null && snap.firstVisibleTopGap > 48) {
		issues.push(
			`Excessive top spacing above first element on phone (${snap.firstVisibleTopGap}px > 48px); remove outer top padding so the layout owns spacing`
		);
	}
	if (spec?.requireFlushRoot) issues.push(...flushRootIssues(snap, vp));
	return issues;
}

function findMissingLabels(
	expected: readonly string[] | undefined,
	present: readonly string[] | undefined,
	omitted: ReadonlySet<string>
): string[] {
	if (!expected?.length) return [];
	const presentSet = new Set((present ?? []).map(normEyeLow));
	return expected.filter((item) => !omitted.has(normEyeLow(item)) && !presentSet.has(normEyeLow(item)));
}

export function navigationAndButtonIssues(snap: RenderedDomSnapshot, spec?: EyeReviewExpectation): string[] {
	if (!spec) return [];
	const issues: string[] = [];
	const omitted = new Set((spec.omitted ?? []).map(normEyeLow));
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	const missingNav = findMissingLabels(spec.expectedNavItems, snap.visibleNavItems, omitted);
	if (missingNav.length) issues.push(`Missing visible navigation items at ${vp}: ${missingNav.slice(0, 8).join(', ')}`);
	const missingBtns = findMissingLabels(spec.expectedButtons, snap.visibleButtons, omitted);
	if (missingBtns.length) issues.push(`Missing or mismatched visible buttons at ${vp}: ${missingBtns.slice(0, 6).join(', ')}`);
	if (spec.requireActiveNav && (snap.visibleNavItems?.length ?? 0) > 0 && !(snap.activeNavItems?.length ?? 0)) {
		issues.push(`No active navigation item marked with aria-current="page" or .is-active at ${vp}`);
	}
	return issues;
}

export function rowAndListAlignmentIssues(snap: RenderedDomSnapshot): string[] {
	const issues: string[] = [];
	const vp = `${snap.viewport.width}x${snap.viewport.height}`;
	if (snap.rowCenterMisalignments?.length) {
		const m = snap.rowCenterMisalignments[0];
		issues.push(
			`Vertical center misalignment in align-items:center row ${m.row} at ${vp} (${m.a} vs ${m.b}, center diff=${m.diffPx}px > 2px); remove asymmetric margin-top/margin-bottom on row children so align-items:center aligns them`
		);
	}
	if (snap.unevenListRowPaddings?.length) {
		const u = snap.unevenListRowPaddings[0];
		issues.push(
			`Uneven vertical spacing inside list row ${u.row} at ${vp} (top=${u.topSpace}px vs bottom=${u.bottomSpace}px, diff=${u.diffPx}px > 4px); use equal padding-top and padding-bottom with margin:0 on row children`
		);
	}
	return issues;
}

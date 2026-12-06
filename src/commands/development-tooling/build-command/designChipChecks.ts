// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot } from './designSelfCheckDefects.types';

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const issue = (artboard: string, problem: string): DesignProblem => ({ artboard, problem });
const chipNumbers = (chips: string[]) =>
	chips.flatMap((text) => [...text.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1])));

/** Defect (4): top-bar status chips on desktop/tablet, compact icon badges on phone. */
export function chipConsistencyProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	const tablet = snapshots.find((s) => s.artboard === 'Tablet');
	const phone = snapshots.find((s) => s.artboard === 'Phone');
	const outsideProblems = [desktop, tablet].flatMap((board) => {
		const outside = board?.statusChips.filter((c) => !c.inTopBar) ?? [];
		return board && outside.length
			? [
					issue(
						board.artboard,
						`${board.artboard} places ${outside.length} status chips outside the top header bar: move status chips into the top bar like desktop.`
					)
				]
			: [];
	});
	const want = (desktop?.statusChips.filter((c) => c.inTopBar) ?? []).map((c) => norm(c.text));
	if (!want.length) return outsideProblems;
	return [
		...outsideProblems,
		...(tablet && !tablet.isOverlay ? tabletChipProblems(tablet, want) : []),
		...(phone && !phone.isOverlay ? phoneChipProblems(phone, want) : [])
	];
}

function tabletChipProblems(tablet: BoardSnapshot, want: string[]): DesignProblem[] {
	const got = tablet.statusChips.filter((c) => c.inTopBar).map((c) => norm(c.text));
	if (!got.length)
		return [
			issue('Tablet', `Tablet is missing the ${want.length} top-bar status chips shown on desktop.`)
		];
	if (got.length !== want.length || want.some((label, i) => got[i] !== label))
		return [
			issue(
				'Tablet',
				`Tablet top-bar status chips (${got.join(', ')}) do not match desktop (${want.join(', ')}).`
			)
		];
	return [];
}

function phoneChipProblems(phone: BoardSnapshot, want: string[]): DesignProblem[] {
	if (phone.statusChips.length)
		return [
			issue(
				'Phone',
				`Phone renders full status chips instead of compact top-bar icon badges matching desktop's ${want.length} status items.`
			)
		];
	const badges = phone.topIconBadges;
	if (badges.length !== want.length)
		return [
			issue(
				'Phone',
				`Phone top bar has ${badges.length} status icon badges, expected ${want.length} matching desktop status chips.`
			)
		];
	const remaining = badges.map((b) => b.count).filter((n): n is number => n !== undefined);
	const badgeNums = [...remaining];
	for (const wantNum of chipNumbers(want)) {
		const idx = remaining.indexOf(wantNum);
		if (idx === -1)
			return [
				issue(
					'Phone',
					`Phone top-bar icon badges (${badgeNums.join(', ')}) miss count ${wantNum} from desktop status chips.`
				)
			];
		remaining.splice(idx, 1);
	}
	return [];
}

// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot, CardSnapshot } from './designSelfCheckDefects.types';

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
const normHeading = (s: string) =>
	norm(s)
		.replace(/\b(?:desktop|tablet|phone)\b/g, '')
		.replace(/\s+/g, ' ')
		.trim();
const chipNumbers = (chips: string[]) =>
	chips.flatMap((text) => [...text.matchAll(/\b(\d+)\b/g)].map((m) => Number(m[1])));

/** Defect (1): designer/explanatory notes drawn inside the page frame. */
export function noteProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.flatMap((s) =>
		s.notes.map((note) => ({
			artboard: s.artboard,
			problem: `Designer or explanatory note drawn inside the page frame ("${note}"): remove notes from the rendered HTML.`
		}))
	);
}

/** Defect (2): desktop/tablet sidebar shorter than the artboard height. */
export function sidebarProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.flatMap((s) => {
		if (!s.sidebar || s.sidebar.bottom >= s.height - 2) return [];
		return [
			{
				artboard: s.artboard,
				problem: `The sidebar ends at ${s.sidebar.bottom}px, short of the ${s.height}px artboard: make the layout shell and sidebar fill 100% of the artboard height.`
			}
		];
	});
}

/** Defect (3): lists whose header declares more items than shown with no "Show N more" control. */
export function phoneListProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.flatMap((s) =>
		s.cards.flatMap((card) => {
			if (!card.declaredTotal || !card.rows.length || card.rows.length >= card.declaredTotal)
				return [];
			const missing = card.declaredTotal - card.rows.length;
			if (card.moreCount === missing) return [];
			return [
				{
					artboard: s.artboard,
					problem: `List "${card.title}" shows ${card.rows.length} of ${card.declaredTotal} items without a "Show ${missing} more" control: show all items or add "Show ${missing} more".`
				}
			];
		})
	);
}

/** Defect (4): top-bar status chips on desktop/tablet, compact icon badges on phone. */
export function chipConsistencyProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	const tablet = snapshots.find((s) => s.artboard === 'Tablet');
	const phone = snapshots.find((s) => s.artboard === 'Phone');
	const problems: DesignProblem[] = [];
	for (const board of [desktop, tablet]) {
		if (!board) continue;
		const outside = board.statusChips.filter((c) => !c.inTopBar);
		if (outside.length)
			problems.push({
				artboard: board.artboard,
				problem: `${board.artboard} places ${outside.length} status chips outside the top header bar: move status chips into the top bar like desktop.`
			});
	}
	const want = (desktop?.statusChips.filter((c) => c.inTopBar) ?? []).map((c) => norm(c.text));
	if (!want.length) return problems;
	if (tablet) problems.push(...tabletChipProblems(tablet, want));
	if (phone) problems.push(...phoneChipProblems(phone, want));
	return problems;
}

function tabletChipProblems(tablet: BoardSnapshot, want: string[]): DesignProblem[] {
	const got = tablet.statusChips.filter((c) => c.inTopBar).map((c) => norm(c.text));
	if (!got.length)
		return [
			{
				artboard: 'Tablet',
				problem: `Tablet is missing the ${want.length} top-bar status chips shown on desktop.`
			}
		];
	if (got.length !== want.length || want.some((label, i) => got[i] !== label))
		return [
			{
				artboard: 'Tablet',
				problem: `Tablet top-bar status chips (${got.join(', ')}) do not match desktop (${want.join(', ')}).`
			}
		];
	return [];
}

function phoneChipProblems(phone: BoardSnapshot, want: string[]): DesignProblem[] {
	if (phone.statusChips.length)
		return [
			{
				artboard: 'Phone',
				problem: `Phone renders full status chips instead of compact top-bar icon badges matching desktop's ${want.length} status items.`
			}
		];
	const badges = phone.topIconBadges;
	if (badges.length !== want.length)
		return [
			{
				artboard: 'Phone',
				problem: `Phone top bar has ${badges.length} status icon badges, expected ${want.length} matching desktop status chips.`
			}
		];
	const badgeNums = badges.map((b) => b.count).filter((n): n is number => n !== undefined);
	const missingNum = chipNumbers(want).find((n) => !badgeNums.includes(n));
	if (missingNum !== undefined)
		return [
			{
				artboard: 'Phone',
				problem: `Phone top-bar icon badges (${badgeNums.join(', ')}) miss count ${missingNum} from desktop status chips.`
			}
		];
	return [];
}

/** Compare heading, action buttons, sections and item content across Desktop, Tablet and Phone. */
export function crossSizeContentProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	if (!desktop) return [];
	const others = snapshots.filter((s) => s !== desktop);
	const problems: DesignProblem[] = [];
	const baseHead = desktop.heading ? normHeading(desktop.heading) : '';
	const baseActions = desktop.actions.map(norm);
	for (const board of others) {
		if (baseHead && normHeading(board.heading ?? '') !== baseHead)
			problems.push({
				artboard: board.artboard,
				problem: `${board.artboard} heading "${board.heading ?? ''}" does not match desktop "${desktop.heading}".`
			});
		const gotActions = new Set(board.actions.map(norm));
		for (const action of baseActions)
			if (!gotActions.has(action))
				problems.push({
					artboard: board.artboard,
					problem: `${board.artboard} is missing action "${action}" shown on desktop.`
				});
		problems.push(...cardParityProblems(desktop.cards, board));
	}
	return problems;
}

function cardParityProblems(baseCards: CardSnapshot[], board: BoardSnapshot): DesignProblem[] {
	const problems: DesignProblem[] = [];
	const byTitle = new Map(board.cards.map((c) => [norm(c.title), c]));
	for (const base of baseCards) {
		const got = byTitle.get(norm(base.title));
		if (!got) {
			problems.push({
				artboard: board.artboard,
				problem: `${board.artboard} is missing list section "${base.title}" shown on desktop.`
			});
			continue;
		}
		problems.push(...rowParityProblems(base, got, board.artboard));
	}
	return problems;
}

function rowParityProblems(
	base: CardSnapshot,
	got: CardSnapshot,
	artboard: string
): DesignProblem[] {
	const baseRows = base.rows.map(norm);
	const gotRows = got.rows.map(norm);
	const mismatch = gotRows.find((row, i) => row !== baseRows[i]);
	if (mismatch !== undefined)
		return [
			{
				artboard,
				problem: `${artboard} list "${base.title}" item "${mismatch}" differs from desktop "${baseRows[gotRows.indexOf(mismatch)] ?? ''}".`
			}
		];
	if (artboard !== 'Phone' && gotRows.length !== baseRows.length)
		return [
			{
				artboard,
				problem: `${artboard} list "${base.title}" shows ${gotRows.length} items instead of desktop's ${baseRows.length}.`
			}
		];
	if (artboard === 'Phone' && gotRows.length < baseRows.length) {
		const missing = baseRows.length - gotRows.length;
		if (got.moreCount !== missing)
			return [
				{
					artboard: 'Phone',
					problem: `Phone list "${base.title}" hides ${missing} of desktop's ${baseRows.length} items without a "Show ${missing} more" control.`
				}
			];
	}
	return [];
}

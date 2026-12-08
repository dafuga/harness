// @harness-uid u_kw7hf3onif
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot, CardSnapshot } from './designSelfCheckDefects.types';

const norm = (s: string) =>
	s
		.replace(/(?:\\[nrt]|[\s\u200b-\u200d\ufeff])+/g, ' ')
		.trim()
		.toLowerCase();
const normHeading = (s: string) =>
	norm(s)
		.replace(/\b(?:desktop|tablet|phone)\b/g, '')
		.replace(/\s+/g, ' ')
		.trim();
/** Build a single self-check problem entry. */
const issue = (artboard: string, problem: string): DesignProblem => ({ artboard, problem });

/** Defect (1): designer/explanatory notes drawn inside the page frame. */
export function noteProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.flatMap((s) =>
		s.notes.map((n) =>
			issue(
				s.artboard,
				`Designer or explanatory note drawn inside the page frame ("${n}"): remove notes from the rendered HTML.`
			)
		)
	);
}

/** Defect (2): desktop/tablet sidebar shorter than the artboard height. */
export function sidebarProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.flatMap((s) =>
		s.sidebar && s.sidebar.bottom < s.height - 2
			? [
					issue(
						s.artboard,
						`The sidebar ends at ${s.sidebar.bottom}px, short of the ${s.height}px artboard: make the layout shell and sidebar fill 100% of the artboard height.`
					)
				]
			: []
	);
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
				issue(
					s.artboard,
					`List "${card.title}" shows ${card.rows.length} of ${card.declaredTotal} items without a "Show ${missing} more" control: show all items or add "Show ${missing} more".`
				)
			];
		})
	);
}

/** Compare heading, action buttons, sections and item content across Desktop, Tablet and Phone. */
export function crossSizeContentProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const desktop = snapshots.find((s) => s.artboard === 'Desktop');
	if (!desktop) return [];
	const baseHead = desktop.heading ? normHeading(desktop.heading) : '';
	const baseActions = [...new Set(desktop.actions.map(norm).filter(Boolean))];
	return [
		...fieldParityProblems(snapshots),
		...snapshots
			.filter((s) => s !== desktop)
			.flatMap((board) => [
				...(baseHead && normHeading(board.heading ?? '') !== baseHead
					? [
							issue(
								board.artboard,
								`${board.artboard} heading "${board.heading ?? ''}" does not match desktop "${desktop.heading}".`
							)
						]
					: []),
				...actionParityProblems(
					baseActions,
					board,
					desktop.isOverlay === true || board.isOverlay === true
				),
				...cardParityProblems(desktop.cards, board)
			])
	];
}

function fieldParityProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const byKey = new Map<string, { label: string; boards: string[] }>();
	for (const s of snapshots)
		for (const f of s.visibleFields ?? []) {
			const k = norm(f);
			if (!k) continue;
			const cur = byKey.get(k) ?? { label: f, boards: [] };
			if (!cur.boards.includes(s.artboard)) cur.boards.push(s.artboard);
			byKey.set(k, cur);
		}
	return snapshots.flatMap((s) => {
		const have = new Set((s.visibleFields ?? []).map(norm));
		return [...byKey.entries()]
			.filter(([k]) => !have.has(k))
			.map(([, { label, boards }]) =>
				issue(s.artboard, `${s.artboard} is missing visible field "${label}" shown on ${boards.join(' and ')}.`)
			);
	});
}

function actionParityProblems(
	baseActions: string[],
	board: BoardSnapshot,
	isOverlay: boolean
): DesignProblem[] {
	const wantActions = new Set(baseActions);
	const gotActions = new Set(board.actions.map(norm).filter(Boolean));
	const skipMissing = isOverlay && board.artboard === 'Phone';
	return [
		...(skipMissing
			? []
			: baseActions
					.filter((a) => !gotActions.has(a))
					.map((a) =>
						issue(board.artboard, `${board.artboard} is missing action "${a}" shown on desktop.`)
					)),
		...[...gotActions]
			.filter((a) => !wantActions.has(a))
			.map((a) =>
				issue(board.artboard, `${board.artboard} adds action "${a}" not shown on desktop.`)
			)
	];
}

function cardParityProblems(baseCards: CardSnapshot[], board: BoardSnapshot): DesignProblem[] {
	const problems: DesignProblem[] = [];
	const buckets = new Map<string, CardSnapshot[]>();
	for (const c of board.cards) {
		const key = norm(c.title);
		const list = buckets.get(key) ?? [];
		list.push(c);
		buckets.set(key, list);
	}
	for (const base of baseCards) {
		const key = norm(base.title);
		const got = buckets.get(key)?.shift();
		if (!got) {
			if (key)
				problems.push(
					issue(
						board.artboard,
						`${board.artboard} is missing list section "${base.title}" shown on desktop.`
					)
				);
		} else problems.push(...rowParityProblems(base, got, board.artboard));
	}
	for (const [key, remaining] of buckets.entries()) {
		if (!key) continue;
		for (const got of remaining)
			problems.push(
				issue(
					board.artboard,
					`${board.artboard} adds list section "${got.title}" not shown on desktop.`
				)
			);
	}
	return problems;
}

function listRefLabel(title: string): string {
	return norm(title) ? `list "${title}"` : 'main list';
}

function untitledRowHint(baseTitle: string, baseRows: string[], gotRows: string[]): string {
	if (norm(baseTitle)) return '';
	const extra = gotRows[baseRows.length];
	if (extra) return ` (extra "${extra}")`;
	const missing = baseRows[gotRows.length] ?? baseRows[0];
	return missing ? ` (missing "${missing}")` : '';
}

function rowParityProblems(
	base: CardSnapshot,
	got: CardSnapshot,
	artboard: string
): DesignProblem[] {
	const baseRows = base.rows.map(norm);
	const gotRows = got.rows.map(norm);
	const label = listRefLabel(base.title);
	const problems: DesignProblem[] = [];
	const shared = Math.min(baseRows.length, gotRows.length);
	for (let i = 0; i < shared; i++) {
		if (gotRows[i] !== baseRows[i])
			problems.push(
				issue(
					artboard,
					`${artboard} ${label} item "${gotRows[i]}" differs from desktop "${baseRows[i]}".`
				)
			);
	}
	if (problems.length) return problems;
	if (
		gotRows.length > baseRows.length ||
		(artboard !== 'Phone' && gotRows.length !== baseRows.length)
	) {
		const hint = untitledRowHint(base.title, baseRows, gotRows);
		return [
			issue(
				artboard,
				`${artboard} ${label} shows ${gotRows.length} items instead of desktop's ${baseRows.length}${hint}.`
			)
		];
	}
	if (
		artboard === 'Phone' &&
		gotRows.length < baseRows.length &&
		got.moreCount !== baseRows.length - gotRows.length
	) {
		const missing = baseRows.length - gotRows.length;
		const hint = untitledRowHint(base.title, baseRows, gotRows);
		return [
			issue(
				'Phone',
				`Phone ${label} hides ${missing} of desktop's ${baseRows.length} items without a "Show ${missing} more" control${hint}.`
			)
		];
	}
	return [];
}

/** One unit, test, type error or check, as a lane reports it. */
export interface BatchRow {
	id: string;
	ok: boolean;
	match?: number;
	ms?: number;
	/** Why a picture did not pass; a test or type error is always an error. */
	why?: 'below-target' | 'no-reference' | 'not-finished';
}

/** @pure A state the prototype does not have is not a fault of the change, and is not a pass. */
function whyOf(error?: string): BatchRow['why'] {
	if (error?.includes('Missing prototype reference')) return 'no-reference';
	if (error === 'Prototype target not reached') return 'below-target';
}

/** @pure What did not pass, with real errors counted apart from pictures without a reference. */
export function notPassing(rows: BatchRow[]) {
	const failed = rows.filter((row) => !row.ok);
	const errors = failed.filter((row) => !row.why);
	return {
		belowTarget: failed.filter((row) => row.why === 'below-target').length,
		noReference: failed.filter((row) => row.why === 'no-reference').length,
		notFinished: failed.filter((row) => row.why === 'not-finished').length,
		errors: errors.length,
		firstErrors: errors.slice(0, 5).map((row) => row.id)
	};
}

/** @pure Whether a row is worse than what main has saved for it: new failures and lower scores. */
export function isWorse(row: BatchRow, main: Map<string, BatchRow>) {
	const before = main.get(row.id);
	// A state nobody has drawn yet is counted, but it is not the change making something worse.
	if (!before && row.why === 'no-reference') return false;
	// Not finished says nothing either way: the run goes to review instead.
	if (row.ok || row.why === 'not-finished') return false;
	if (!before || before.ok) return true;
	return row.match !== undefined && before.match !== undefined && row.match < before.match - 0.5;
}

/**
 * @pure A run passes only when every lane ran, everything main measured gave a result again and
 * nothing is worse. Part of a run, or a run with nothing to compare with, is at best to review.
 */
export function verdict(
	run: { rows: BatchRow[]; broken: string[]; first?: BatchRow },
	main: Map<string, BatchRow> | undefined,
	partial: boolean
) {
	if (run.first) return 'fail';
	const ran = new Set(run.rows.map((row) => row.id));
	const missing = [...(main?.keys() ?? [])].filter((id) => !ran.has(id));
	if (missing.length)
		run.broken.push(`${missing.length} results main has are missing, such as ${missing[0]}`);
	const cut = run.rows.filter((row) => row.why === 'not-finished');
	if (cut.length) run.broken.push(`${cut.length} files not finished, such as ${cut[0]!.id}`);
	const unjudged = !main && run.rows.some((row) => !row.ok);
	return partial || unjudged || run.broken.length ? 'review' : 'pass';
}

/** @pure Pictures of each page: what passed, is below target, or has nothing to compare with. */
export function perPage(rows: BatchRow[]) {
	const pages: Record<string, Record<'passed' | 'below90' | 'noReference' | 'errors', number>> = {};
	for (const row of rows) {
		if (!row.id.startsWith('page-')) continue;
		const counts = (pages[row.id.split('-')[1]!] ??= {
			passed: 0,
			below90: 0,
			noReference: 0,
			errors: 0
		});
		if (row.ok) counts.passed++;
		else if (row.why === 'below-target') counts.below90++;
		else if (row.why === 'no-reference') counts.noReference++;
		else counts.errors++;
	}
	return pages;
}

/** @pure The rows a line of lane output holds: reporter lines, the engine's result, type errors. */
export function laneRows(lane: string, line: string): BatchRow[] {
	if (line.startsWith('@@'))
		try {
			return [JSON.parse(line.slice(2))];
		} catch {
			// A broken line is a failure to look at, never a pass and never a crash.
			return [{ id: 'unreadable ' + lane + ' result: ' + line.slice(0, 120), ok: false }];
		}
	if (lane === 'types') {
		const found = /^(.+?)\(\d+,\d+\): error (TS\d+: .*)$/.exec(line);
		return found ? [{ id: found[1] + ' ' + found[2], ok: false }] : [];
	}
	if (lane !== 'pictures' || !line.startsWith('{"')) return [];
	const rows = (JSON.parse(line).rows ?? []) as {
		id: string;
		error?: string;
		match?: number;
		elapsedMs: number;
		designPassed?: boolean;
		gap?: object;
	}[];
	return rows.map(({ id, error, match, elapsedMs, designPassed, gap }) => {
		// Only a picture that was compared and reached its target passed.
		const ok = designPassed === true && !error && !gap;
		const why = gap ? 'no-reference' : whyOf(error);
		return { id, ok, match, ms: elapsedMs, why };
	});
}

/** One unit, test, type error or check, as a lane reports it. */
export interface BatchRow {
	id: string;
	ok: boolean;
	match?: number;
	ms?: number;
}

/** @pure Whether a row is worse than what main has saved for it: new failures and lower scores. */
export function isWorse(row: BatchRow, main: Map<string, BatchRow>) {
	const before = main.get(row.id);
	if (row.ok) return false;
	if (!before || before.ok) return true;
	return row.match !== undefined && before.match !== undefined && row.match < before.match - 0.5;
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
	}[];
	return rows.map(({ id, error, match, elapsedMs }) => ({
		id,
		ok: !error,
		match,
		ms: elapsedMs
	}));
}

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Receipt, UnitJob } from '../checkUnitProtocol.types';
import type { Line } from './checkUnitProgress.types';

function readLines(path: string): Line[] {
	if (!existsSync(path)) return [];
	return readFileSync(path, 'utf8')
		.split('\n')
		.flatMap((text) => {
			try {
				return text ? [JSON.parse(text) as Line] : [];
			} catch {
				return []; // A run stopped while writing leaves half a line.
			}
		});
}

/** A failed code unit, a timeout or a result its group never confirmed runs again. */
function reusable({ row, final }: Line, job: UnitJob, scored: boolean) {
	if (!final) return false;
	if (job.shot && scored) return !row.error || row.match !== undefined;
	return !row.error;
}

/**
 * Every finished unit of one tree on one computer, one JSON line each, readable during the run.
 * A file without `.done` belongs to a run that did not finish, and the next run takes it up.
 */
export function unitProgress(home: string, key: { tree: string; host: string; mode: string }) {
	const dir = join(home, 'progress', key.tree);
	const path = join(dir, `${key.host}.${key.mode}.jsonl`);
	mkdirSync(dir, { recursive: true });
	const last = new Map(readLines(path).map((line) => [line.row.id, line]));
	return {
		path,
		resumed(jobs: readonly UnitJob[], scored: boolean): Receipt[] {
			return jobs.flatMap((job) => {
				const line = last.get(job.id);
				return line && reusable(line, job, scored) ? [line.row] : [];
			});
		},
		save(rows: readonly Receipt[], final: boolean) {
			if (!rows.length) return;
			appendFileSync(path, rows.map((row) => JSON.stringify({ row, final }) + '\n').join(''));
		},
		/** A run whose checkout changed proves nothing, so its results are dropped. */
		finish(valid: boolean) {
			if (!existsSync(path)) return;
			if (valid) renameSync(path, path.replace(/\.jsonl$/, '.done.jsonl'));
			else rmSync(path);
		}
	};
}

import { randomUUID } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readFileSync,
	readdirSync,
	renameSync,
	writeFileSync
} from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import type { Receipt } from './checkUnitProtocol.types';
import type { UnitScore } from './checkUnitScores.types';

const treePattern = /^[a-f0-9]{40}$/;

/** Fonts differ between computers, so scores only compare with the same computer. */
export function scoreHost(row: Pick<Receipt, 'host'>, env = process.env): string {
	if (row.host) return row.host;
	return env.GITHUB_ACTIONS === 'true' ? 'github-' + process.platform : hostname();
}

const key = (id: string, host: string) => host + '\0' + id;

export class TreeScores {
	private readonly scores = new Map<string, UnitScore>();

	constructor(rows: readonly UnitScore[] = []) {
		for (const row of rows) this.scores.set(key(row.id, row.host), row);
	}

	get(id: string, host: string): UnitScore | undefined {
		return this.scores.get(key(id, host));
	}

	rows(): UnitScore[] {
		return [...this.scores.values()];
	}
}

const directory = (home: string, tree: string) => join(home, 'tree-scores', tree);

function readBatch(path: string): UnitScore[] {
	try {
		const rows = JSON.parse(readFileSync(path, 'utf8')) as UnitScore[];
		return Array.isArray(rows) ? rows : [];
	} catch {
		return [];
	}
}

export function readScores(home: string, tree: string): TreeScores {
	const dir = directory(home, tree);
	if (!treePattern.test(tree) || !existsSync(dir)) return new TreeScores();
	// File names start with a timestamp, so the latest result for a unit wins.
	const batches = readdirSync(dir)
		.filter((file) => file.endsWith('.json'))
		.sort();
	return new TreeScores(batches.flatMap((file) => readBatch(join(dir, file))));
}

export function toScore(row: Receipt): UnitScore {
	return {
		id: row.id,
		host: scoreHost(row),
		match: row.match,
		designPassed: row.designPassed,
		error: row.error
	};
}

/** Each run adds one file, so runs on the same tree never overwrite each other. */
export function recordScores(home: string, tree: string, rows: readonly UnitScore[]): void {
	if (!treePattern.test(tree) || !rows.length) return;
	const dir = directory(home, tree);
	mkdirSync(dir, { recursive: true });
	const name = String(Date.now()).padStart(15, '0') + '-' + randomUUID();
	const temporary = join(dir, name + '.tmp');
	writeFileSync(temporary, JSON.stringify(rows));
	renameSync(temporary, join(dir, name + '.json'));
}

/** A unit the change cannot reach keeps the score it had on the base tree. */
export function carryScores(
	home: string,
	trees: { base: string; head: string },
	affected: ReadonlySet<string>
): void {
	if (trees.base === trees.head) return;
	const known = readScores(home, trees.head);
	const carried = readScores(home, trees.base)
		.rows()
		.filter((row) => !affected.has(row.id) && !known.get(row.id, row.host));
	recordScores(home, trees.head, carried);
}

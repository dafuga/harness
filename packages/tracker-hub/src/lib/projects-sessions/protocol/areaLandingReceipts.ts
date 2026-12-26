import { confirmReceipt } from '@dafuga01/factory-runtime/modules/confirmReceipt';
import type { Landing, Receipt } from './areaLanding.types';

export const receiptSchema = `
 CREATE TABLE IF NOT EXISTS landing_checks(
 ticket TEXT PRIMARY KEY,repo TEXT NOT NULL,node TEXT NOT NULL,id TEXT,pr INTEGER,
 base TEXT NOT NULL,head TEXT NOT NULL,tree TEXT NOT NULL,mode TEXT NOT NULL,
 checkCount INTEGER NOT NULL, requestId TEXT,recordedAt INTEGER NOT NULL,generation INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS landing_lookup ON landing_checks(repo,base,tree);
`;

const confirmLanding = confirmReceipt({ outcomes: ['checked'] });
const miss = { allowed: false, reason: 'No exact passing check receipt' };

function save(sql: SqlStorage, r: Landing, now: number) {
	const { ticket, repo, node, id, pr, base, tree, head, mode, checkCount, requestId } = r;
	if (!base || !tree || !head || !mode || !checkCount) return;
	sql.exec(
		`INSERT INTO landing_checks VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)
 ON CONFLICT(ticket) DO NOTHING`,
		ticket,
		repo,
		node,
		id ?? null,
		pr ?? null,
		base,
		head,
		tree,
		mode,
		checkCount,
		requestId ?? null,
		now,
		r.generation
	);
}

function lookup(sql: SqlStorage, r: Landing) {
	const { ticket, repo, node, id, pr, base, tree, head } = r;
	if (!base || !tree || !head) return;
	return sql
		.exec<Receipt>(
			`SELECT base,head,tree,mode,node AS host,checkCount,requestId,recordedAt
 FROM landing_checks WHERE generation=? AND repo=? AND base=? AND tree=? AND head=?
 AND ticket=? AND node=? AND id IS ? AND pr IS ?`,
			r.generation,
			repo,
			base,
			tree,
			head,
			ticket,
			node,
			id ?? null,
			pr ?? null
		)
		.toArray()[0];
}

export function receipt(sql: SqlStorage, r: Landing, now: number) {
	// A tree-only lookup cannot attest which commit the caller will publish.
	if (!r.base || !r.tree || !r.head) return miss;
	if (r.action === 'record-receipt') save(sql, r, now);
	else
		sql.exec(
			`INSERT OR IGNORE INTO landing_checks
 SELECT ?,repo,?,?,?,base,head,tree,mode,checkCount,requestId,recordedAt,generation
 FROM landing_checks WHERE generation=? AND repo=? AND base=? AND tree=? AND head=? ORDER BY recordedAt DESC LIMIT 1`,
			r.ticket,
			r.node,
			r.id ?? null,
			r.pr ?? null,
			r.generation,
			r.repo,
			r.base,
			r.tree,
			r.head
		);
	const result = confirmLanding(lookup(sql, r), {
		parse: (value) => (value && typeof value === 'object' ? (value as Receipt) : undefined),
		match: (row) =>
			row.base === r.base && row.head === r.head && row.tree === r.tree && row.host === r.node
				? 'checked'
				: undefined
	});
	if (!result.confirmed) return miss;
	const row = result.receipt;
	return {
		allowed: true,
		reason: 'Passing check receipt',
		receipt: { ...row, requestId: row.requestId ?? undefined }
	};
}

export function checked(sql: SqlStorage, r: Landing) {
	if (!r.base || !r.head) return false;
	return (
		sql
			.exec(
				`SELECT 1 FROM landing_checks WHERE generation=? AND ticket=? AND node=? AND id=? AND pr=?
 AND repo=? AND base=? AND head=? AND (tree=? OR ? IS NULL)`,
				r.generation,
				r.ticket,
				r.node,
				r.id!,
				r.pr!,
				r.repo,
				r.base,
				r.head,
				r.tree ?? null,
				r.tree ?? null
			)
			.toArray().length > 0
	);
}

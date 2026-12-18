import type { Claim, Owner } from './areaLanding.types';

export const areaClaimsSchema = `
 CREATE TABLE IF NOT EXISTS area_claims(
 id TEXT PRIMARY KEY,repo TEXT NOT NULL,node TEXT NOT NULL,token TEXT NOT NULL,
 attempt INTEGER NOT NULL,areas TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS area_repo ON area_claims(repo);
 CREATE TRIGGER IF NOT EXISTS area_closed AFTER UPDATE ON items
 WHEN json_extract(NEW.state,'$.deleted')=1 OR
 (json_extract(OLD.state,'$.status') IS NOT json_extract(NEW.state,'$.status')
 AND json_extract(NEW.state,'$.status') IN ('blocked','done','ignored'))
 BEGIN DELETE FROM area_claims WHERE id=NEW.id; END;
 CREATE TRIGGER IF NOT EXISTS area_stop AFTER INSERT ON ops
 BEGIN DELETE FROM area_claims WHERE id=NEW.item_id AND node=NEW.node AND (
 (token=json_extract(NEW.fields,'$.area_release') AND attempt=json_extract(NEW.fields,'$.area_attempt'))
 OR (json_type(NEW.fields,'$.area_stop_idle')='text' AND
 (token GLOB 'manual:*' OR token=json_extract(NEW.fields,'$.area_stop_idle')))); END;
`;

function eligible(sql: SqlStorage, req: Claim) {
	return (
		sql
			.exec(
				`SELECT 1 FROM items WHERE id=? AND NOT coalesce(json_extract(state,'$.deleted'),0)
 AND (json_extract(state,'$.auto')=? OR (json_extract(state,'$.auto') IS NULL AND ? GLOB 'manual:*'))
 AND (json_extract(state,'$.status') IN ('open','in_progress') OR
 (json_extract(state,'$.status')='blocked' AND json_extract(state,'$.resolved')=1
 AND NOT coalesce(json_extract(state,'$.needs_daniel'),0)
 AND json_extract(clocks,'$.answer') > json_extract(clocks,'$.status')))`,
				req.id,
				req.token,
				req.token
			)
			.toArray().length > 0
	);
}
function requested(req: Claim, own?: Owner) {
	const held: string[] = JSON.parse(own?.areas ?? '[]');
	const paths = new Set(req.areas);
	if (!req.mode) return [...new Set([...held, ...paths])].sort();
	if (!own || !paths.size) return;
	if (req.mode === 'replace') return [...paths].sort();
	if (req.areas.every((path) => held.includes(path)))
		return held.filter((path) => !paths.has(path));
}

function canonical(path: string) {
	return path.normalize('NFC').toLowerCase();
}
function overlaps(owners: Owner[], areas: string[]) {
	const paths = areas.map(canonical);
	return owners.filter((owner) => {
		const held: string[] = JSON.parse(owner.areas);
		return held
			.map(canonical)
			.some((a) =>
				paths.some(
					(b) => a === '.' || b === '.' || a === b || a.startsWith(b + '/') || b.startsWith(a + '/')
				)
			);
	});
}

function owns(owner: Owner, req: Claim) {
	return (
		owner.node === req.node &&
		owner.repo === req.repo &&
		owner.token === req.token &&
		owner.attempt === req.attempt
	);
}

function refused(reason: string, holders?: string[]) {
	return { allowed: false, recorded: false, reason, holders, warnings: [] };
}

export function claimAreas(sql: SqlStorage, req: Claim) {
	sql.exec(areaClaimsSchema);
	const owners = sql
		.exec<Owner>('SELECT * FROM area_claims WHERE repo=? OR id=? ORDER BY rowid', req.repo, req.id)
		.toArray();
	const own = owners.find((o) => o.id === req.id);
	if (own && !owns(own, req)) return refused('Claim belongs to another launch');
	const areas = requested(req, own);
	if (!areas) return refused('Use exact paths from the current session claim');
	const others = owners.filter((o) => o !== own);
	const holders = overlaps(others, areas).map((o) => o.id);
	if (holders.length) return refused('waiting for ' + holders.join(', '), holders);
	const near = overlaps(others, req.inferred);
	const warnings = near.map((o) => 'Possible overlap with ' + o.id + ' on ' + o.node);
	if (!areas.length && !req.mode)
		return { allowed: true, recorded: false, reason: 'No declared areas to claim', warnings };
	if (!eligible(sql, req)) return refused('Waiting for the current launch on the Tracker hub');
	return reserve(sql, req, areas, { own, warnings });
}
function reserve(
	sql: SqlStorage,
	req: Claim,
	areas: string[],
	{ own, warnings }: { own?: Owner; warnings: string[] }
) {
	const json = JSON.stringify(areas);
	const reason =
		'Area claim on ' +
		req.repo +
		' by ' +
		req.id +
		' (' +
		req.node +
		'): ' +
		(areas.join(', ') || 'released all paths');
	const result = { allowed: true, recorded: true, reason, warnings };
	if (own?.areas === json) return result;
	const { id, repo, node, token, attempt } = req;
	if (!areas.length) sql.exec('DELETE FROM area_claims WHERE id=?', id);
	else
		sql.exec(
			`INSERT INTO area_claims VALUES(?,?,?,?,?,?)
 ON CONFLICT(id) DO UPDATE SET areas=excluded.areas`,
			id,
			repo,
			node,
			token,
			attempt,
			json
		);
	const area_claim = areas.length ? { label: reason, node, token, attempt } : null;
	return { ...result, fields: { 'note+': reason, area_claim } };
}

export function claimsDrained(sql: SqlStorage) {
	sql.exec(areaClaimsSchema);
	return sql.exec('SELECT 1 FROM area_claims LIMIT 1').toArray().length === 0;
}

// @harness-uid u_xysbnkrzcc
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { completedLoops, featureDocuments, filesBelow } from './featureStatusSources';

const evidenceRef = 'refs/heads/harness-evidence';

/** Reports stale planned labels without changing a document or deciding that work shipped. */
export function featureStatusReport(root: string, verifiedUnitIds: ReadonlySet<string>) {
	const docs = featureDocuments(root);
	const planned = docs.filter(({ status }) => status === 'planned');
	const loops = completedLoops(
		root,
		planned.map((doc) => doc.path)
	);
	const stalePlanned = planned.flatMap(({ path, metadata }) => {
		const reasons: string[] = [];
		for (const loop of loops.get(path) ?? []) reasons.push(`complete loop ${loop}`);
		const verified = metadata.unitIds.filter((id) => verifiedUnitIds.has(id));
		if (verified.length > 0) reasons.push(`verified units ${verified.join(', ')}`);
		return reasons.length > 0 ? [{ path, reasons }] : [];
	});
	return {
		documents: docs.length,
		planned: docs.filter((doc) => doc.status === 'planned').length,
		implemented: docs.filter((doc) => doc.status === 'implemented').length,
		classificationMismatches: docs.flatMap(({ path, status, metadata }) =>
			metadata.status === status
				? []
				: [{ path, folderStatus: status, frontmatterStatus: metadata.status }]
		),
		stalePlanned,
		missingOwnershipOrDateEvidence: docs.flatMap(({ path, metadata }) => {
			const missing = [
				...(metadata.owner === null || metadata.owner === undefined ? ['owner'] : []),
				...(metadata.reviewedAt === null || metadata.reviewedAt === undefined ? ['reviewedAt'] : [])
			];
			return missing.length > 0 ? [{ path, fields: missing }] : [];
		})
	};
}

/** Units explicitly linked to feature docs by their manifest documentation field. */
export function linkedUnits(root: string): Map<string, string[]> {
	const linked = new Map<string, string[]>();
	const unitsDirectory = join(root, 'specification', 'units');
	for (const file of filesBelow(unitsDirectory).filter((path) => path.endsWith('.json'))) {
		try {
			const unit = JSON.parse(readFileSync(file, 'utf8')) as {
				id?: unknown;
				documentation?: unknown;
			};
			if (typeof unit.id !== 'string' || typeof unit.documentation !== 'string') continue;
			const ids = linked.get(unit.documentation) ?? [];
			ids.push(unit.id);
			linked.set(unit.documentation, ids);
		} catch {
			// Invalid unit manifests remain the responsibility of the existing units check.
		}
	}
	return linked;
}

/** A passed, committed verification record is a warning signal only, never shipment evidence. */
export function verifiedUnitsInHistory(root: string, unitIds: ReadonlySet<string>): Set<string> {
	if (unitIds.size === 0 || !refExists(root, evidenceRef)) return new Set();
	const verified = new Set<string>();
	const candidates = matchingRecords(root, unitIds);
	for (const result of candidates.split('\n').filter(Boolean)) {
		try {
			const record = JSON.parse(git(root, ['show', result])) as {
				status?: string;
				components?: Array<{ unit?: string }>;
			};
			if (record.status !== 'passed') continue;
			for (const { unit } of record.components ?? []) {
				if (unit && unitIds.has(unit)) verified.add(unit);
			}
			if (verified.size === unitIds.size) break;
		} catch {
			// Missing or malformed historical records are not verification evidence.
		}
	}
	return verified;
}

function matchingRecords(root: string, unitIds: ReadonlySet<string>) {
	const patterns = [...unitIds].map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
	const pattern = `"unit"[[:space:]]*:[[:space:]]*"(${patterns.join('|')})"`;

	try {
		return git(root, ['grep', '-l', '-E', pattern, evidenceRef, '--', 'records/**/record.json']);
	} catch (error) {
		if ((error as { status?: number }).status === 1) return '';
		throw error;
	}
}

function refExists(root: string, ref: string): boolean {
	try {
		git(root, ['rev-parse', '--verify', ref]);
		return true;
	} catch {
		return false;
	}
}

function git(root: string, args: string[]): string {
	return execFileSync('git', ['-C', root, ...args], {
		encoding: 'utf8',
		maxBuffer: 16 * 1024 * 1024,
		timeout: 120000
	});
}

export function main(): void {
	const root = process.cwd();
	const linked = linkedUnits(root);
	const docs = featureDocuments(root);
	const featurePaths = new Set(docs.map(({ path }) => path));
	const declaredUnits = new Set(
		docs.flatMap(({ path, metadata }) => [...metadata.unitIds, ...(linked.get(path) ?? [])])
	);
	const report = featureStatusReport(root, verifiedUnitsInHistory(root, declaredUnits));
	if (process.argv.includes('--check') && report.classificationMismatches.length > 0)
		process.exitCode = 1;
	console.log(
		JSON.stringify(
			{
				...report,
				unitLinks: [...linked.entries()]
					.filter(([path]) => featurePaths.has(path))
					.map(([path, unitIds]) => ({ path, unitIds })),
				ownershipAndDateEvidence: 'unknown unless owner and reviewedAt are explicitly present'
			},
			null,
			2
		)
	);
}

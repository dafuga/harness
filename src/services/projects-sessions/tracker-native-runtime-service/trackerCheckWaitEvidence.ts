// @harness-uid u_bl6xl2h4a3
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { openSqlite } from '../../../adapters/development-tooling/openSqlite';
import { trackerCheckWaitReports } from '../../../utils/projects-sessions/trackerMachineWait';
import type { TrackerMachineWaitRow } from './trackerMachineWaitRows.types';

const trackerSharedCheckHome = join(homedir(), '.local', 'state', 'harness', 'shared-checks');
const submission = z.object({
	id: z.uuid(),
	item: z.string().regex(/^[a-z0-9]{6,12}$/),
	commit: z.string(),
	exact: z.literal(true),
	release: z.boolean()
});
const verdict = z.object({
	status: z.literal('passed'),
	mode: z.enum(['focused', 'release']),
	testedCommit: z.string()
});

/** Read only the existing queue on this host. Missing, unreadable and nonpassing rows give no proof. */
export function localCheckWaitProofs(
	waits: readonly TrackerMachineWaitRow[],
	host: string,
	path: string = join(trackerSharedCheckHome, 'queue.sqlite')
): z.infer<typeof trackerCheckWaitReports> {
	const checks = waits.flatMap(({ id, wait }) =>
		wait.prerequisites.flatMap((condition) =>
			condition.kind === 'check-receipt' && condition.host === host
				? [{ item: id, scope: wait.scope, ...condition }]
				: []
		)
	);
	if (!checks.length || !existsSync(path)) return [];
	try {
		const db = openSqlite(path, true);
		try {
			const read = db.prepare(
				'SELECT request, result FROM requests WHERE id = ? AND result IS NOT NULL'
			);
			return checks
				.flatMap((check) => matchCheckProof(check, read.get(check.request)))
				.slice(0, 500);
		} finally {
			db.close();
		}
	} catch {
		return [];
	}
}

function matchCheckProof(proof: z.infer<typeof trackerCheckWaitReports>[number], row: unknown) {
	if (!row) return [];
	const raw = row as { request: string; result: string };
	try {
		const input = submission.safeParse(JSON.parse(raw.request)).data;
		const result = verdict.safeParse(JSON.parse(raw.result)).data;
		if (!input || !result) return [];
		return provesWait(proof, input, result) ? [trackerCheckWaitReports.element.parse(proof)] : [];
	} catch {
		return [];
	}
}

function provesWait(
	{ item, request, commit, scope }: z.infer<typeof trackerCheckWaitReports>[number],
	input: z.infer<typeof submission>,
	result: z.infer<typeof verdict>
) {
	return (
		input.id === request &&
		item.startsWith(input.item) &&
		input.commit === commit &&
		result.testedCommit === commit &&
		input.release === (scope === 'release') &&
		result.mode === scope
	);
}

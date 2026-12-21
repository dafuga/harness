import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { unitJobs } from '../../../../../scripts/shared-checks/checkUnitJobs';
import { designTarget } from '../../../planning-collaboration/design-command/prototypeDesignTarget';
import type { FactoryJsonRecord } from '../factoryBuild.types';
import { commandOutput } from '../LandFactory/landFactoryProcess';

const unreached = 'Prototype target not reached';
// A refined picture always differs from the last approved one. Landing asks for that approval.
const unapproved = 'Build reference requires approval';
const engineSchema = z.object({
	head: z.string(),
	elapsedMs: z.number(),
	rows: z.array(
		z.object({
			id: z.string(),
			match: z.number().optional(),
			designPassed: z.boolean().optional(),
			error: z.string().optional()
		})
	)
});
type EngineRow = z.infer<typeof engineSchema>['rows'][number];

/** The engine keeps its own warm pool, so a round never opens a second browser pool. */
export async function runDesignUnits(root: string, commit: string, ids: string[], timeout: number) {
	const folder = mkdtempSync(join(tmpdir(), 'harness-refine-units-'));
	const file = join(folder, 'units.json');
	try {
		writeFileSync(file, JSON.stringify(ids));
		// Without --full the engine leaves out the rows it already knows.
		const args = ['src/cli/index.ts', 'test', 'units', '--json', '--design', '--full'];
		const pins = ['--commit', commit, '--units-file', file];
		const { text } = await commandOutput('bun', [...args, ...pins], root, timeout);
		const last = text
			.split('\n')
			.reverse()
			.find((line) => line.startsWith('{"'));
		if (!last) throw Error('The unit engine returned no result: ' + text.trim().slice(-300));
		return engineSchema.parse(JSON.parse(last));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

/** `unit-engine:measure`: every case of the parts at one commit. A case without a result fails. */
export async function refineMeasure(
	_root: string,
	request: FactoryJsonRecord,
	run: typeof runDesignUnits = runDesignUnits
) {
	const worktree = z.string().min(1).parse(request.worktree);
	const commit = z.string().parse(request.commit);
	const parts = new Set(z.array(z.string()).min(1).parse(request.parts));
	const timeout = z.number().positive().max(1_800_000).parse(request.timeoutMs);
	const shots = unitJobs(worktree).flatMap((job) =>
		job.shot && parts.has(job.shot.part) ? [{ id: job.id, shot: job.shot }] : []
	);
	const found = new Set(shots.map(({ shot }) => shot.part));
	const absent = [...parts].filter((part) => !found.has(part));
	if (absent.length) throw Error('No pictures to measure for ' + absent.join(', '));
	const result = await run(
		worktree,
		commit,
		shots.map(({ id }) => id),
		timeout
	);
	if (result.head !== commit) throw Error('The engine measured another commit');
	const rows = new Map(result.rows.map((row) => [row.id, row]));
	const picture = (id: string, suffix: string) => {
		const path = join(worktree, 'packages/hub/.cache/unit-candidates', id + suffix);
		return existsSync(path) ? path : null;
	};
	return {
		commit,
		elapsedMs: Math.round(result.elapsedMs),
		cases: shots.map(({ id, shot }) => ({
			id,
			part: shot.part,
			kind: shot.kind,
			state: shot.state,
			viewport: shot.viewport,
			target: designTarget(shot.part),
			...caseResult(rows.get(id)),
			picture: picture(id, '.png'),
			difference: picture(id, '.diff.png')
		}))
	};
}

/** Below target is a score, not an error; everything else the engine reports is one. */
function caseResult(row: EngineRow | undefined) {
	if (!row) return { match: null, passed: false, needsApproval: false, error: 'Not measured' };
	const match = row.match ?? null;
	const needsApproval = row.error === unapproved;
	const error = row.error && row.error !== unreached && !needsApproval ? row.error : null;
	const passed = match !== null && row.designPassed === true && !error;
	return { match, passed, needsApproval, error: error ?? (match === null ? 'No score' : null) };
}

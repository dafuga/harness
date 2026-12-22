import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { z } from 'zod';
import { unitJobs } from '../../../../../scripts/shared-checks/checkUnitJobs';
import type { Shot } from '../../../../../scripts/shared-checks/checkUnitProtocol.types';
import { readReference } from '../../../../../scripts/shared-checks/checkUnitReferences';
import { designTarget } from '../../../planning-collaboration/design-command/prototypeDesignTarget';
import type { FactoryJsonRecord } from '../factoryBuild.types';
import { commandOutput } from '../LandFactory/landFactoryProcess';
import { computeImageBoxDeltas } from './existingUiDiagnostics';
import { includeLandPhases } from '../../../../utils/development-tooling/buildTiming';

const unreached = 'Prototype target not reached';
// A refined picture always differs from the last approved one. Landing asks for that approval.
const unapproved = 'Build reference requires approval';
const rowSchema = z.object({
	id: z.string(),
	match: z.number().optional(),
	designPassed: z.boolean().optional(),
	error: z.string().optional(),
	/** The approved plan says the prototype has no picture of this state. */
	gap: z.object({ kind: z.string(), reason: z.string() }).optional()
});
/** `reused` holds the pictures that already passed on exactly this source. */
const engineSchema = z.object({
	head: z.string(),
	elapsedMs: z.number(),
	stages: z.looseObject({ previewMs: z.number(), picturesMs: z.number() }).partial().optional(),
	rows: z.array(rowSchema),
	reused: z.array(rowSchema)
});
type EngineRow = z.infer<typeof rowSchema>;

/** The engine's own reason, which stands above a stack trace. */
const failure = (text: string) =>
	/^error: .+/im.exec(text)?.[0].slice(0, 300) ?? text.trim().slice(-300);

/** Idle while the model writes, so another run may neither share this pool nor stop it. */
const ownPool = {
	HARNESS_UNIT_POOL_EPHEMERAL: 'private',
	HARNESS_UNIT_POOL_IDLE_MS: '300000',
	// Two runs share the capture host.
	HARNESS_UNIT_POOL_CONTEXTS: '3'
};

/** The engine keeps its own warm pool, so a round never opens a second browser pool. */
export async function runDesignUnits(root: string, commit: string, ids: string[], timeout: number) {
	const folder = mkdtempSync(join(tmpdir(), 'harness-refine-units-'));
	const file = join(folder, 'units.json');
	try {
		writeFileSync(file, JSON.stringify(ids));
		const args = ['src/cli/index.ts', 'test', 'units', '--json', '--design'];
		const pins = ['--commit', commit, '--units-file', file];
		const { text } = await commandOutput('bun', [...args, ...pins], root, timeout, ownPool);
		const last = text
			.split('\n')
			.reverse()
			.find((line) => line.startsWith('{"'));
		if (!last) throw Error('The unit engine returned no result: ' + failure(text));
		return engineSchema.parse(JSON.parse(last));
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

/** Previews are built first, then the pictures are taken and compared in one go. */
function noteStages({
	previewMs = 0,
	picturesMs = 0
}: z.infer<typeof engineSchema>['stages'] = {}) {
	const events = [
		{ phase: 'pool', part: 'preview', startMs: 0, elapsedMs: previewMs },
		{ phase: 'capture', part: 'pictures', startMs: previewMs, elapsedMs: picturesMs }
	];
	includeLandPhases(JSON.stringify({ timing: { wallMs: previewMs + picturesMs, events } }));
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
	noteStages(result.stages);
	if (result.head !== commit) throw Error('The engine measured another commit');
	const rows = new Map([...result.reused, ...result.rows].map((row) => [row.id, row]));
	const picture = (id: string, suffix: string) => {
		const path = join(worktree, 'packages/hub/.cache/unit-candidates', id + suffix);
		return existsSync(path) ? path : null;
	};
	const measured = (id: string, shot: Shot) => {
		const result = caseResult(rows.get(id));
		const image = picture(id, '.png');
		const boxes = image && !result.passed ? boxChanges(worktree, shot, image) : [];
		return { ...result, picture: image, difference: picture(id, '.diff.png'), boxes };
	};
	// Nothing can be refined toward a picture that does not exist. Landing lists these states.
	const drawn = shots.filter(({ id }) => !isGap(rows.get(id)));
	return {
		commit,
		elapsedMs: Math.round(result.elapsedMs),
		cases: drawn.map(({ id, shot }) => ({
			id,
			part: shot.part,
			kind: shot.kind,
			state: shot.state,
			viewport: shot.viewport,
			target: designTarget(shot.part),
			// The engine cannot compare test data yet, so it never claims a difference.
			dataDiffers: false,
			...measured(id, shot)
		}))
	};
}

/** Where the content sits compared with the prototype. No reference picture, no boxes. */
function boxChanges(root: string, shot: Shot, image: string) {
	try {
		const expected = PNG.sync.read(readReference(root, shot).image);
		return computeImageBoxDeltas(expected, PNG.sync.read(readFileSync(image)));
	} catch {
		return [];
	}
}

/** A row that also failed or scored was measured, so it stays a case. */
const isGap = (row: EngineRow | undefined) =>
	!!row?.gap && row.error === undefined && row.match === undefined;

/** Below target is a score, not an error; everything else the engine reports is one. */
function caseResult(row: EngineRow | undefined) {
	if (!row) return { match: null, passed: false, needsApproval: false, error: 'Not measured' };
	const match = row.match ?? null;
	const needsApproval = row.error === unapproved;
	const error = row.error && row.error !== unreached && !needsApproval ? row.error : null;
	const passed = match !== null && row.designPassed === true && !error;
	return { match, passed, needsApproval, error: error ?? (match === null ? 'No score' : null) };
}

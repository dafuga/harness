// @harness-uid u_kw7hf3onif
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { HandoffRequest } from './buildFailureHandoff.types';
import { turnsSpent } from './buildRetry';
import { roundCoders } from './buildRoundCoder';
import { readSheetBands } from './buildSheet';
import type { SheetPicture } from './buildSheet.types';
import { partStem } from './buildTaskInput';

export const mockRun = (env: Record<string, string | undefined>) =>
	env.HARNESS_BUILD_MOCK === '1' || env.HARNESS_BUILD_MOCK_RUNNER === '1';

/** Outside every task folder, so the evidence outlives the worktree that built the part. */
function evidenceRoot(root: string, env: Record<string, string | undefined>) {
	if (env.HARNESS_BUILD_EVIDENCE_DIR) return env.HARNESS_BUILD_EVIDENCE_DIR;
	if (mockRun(env)) return join(root, '.cache/harness/build-failures');
	return join(homedir(), '.local/state/harness/build-failures');
}

/**
 * One failed part's folder: design crop, built picture, tester verdict, the coder's brief and
 * contract, its diff and the receipt rows. What the build never had is simply absent.
 */
export async function writeFailureEvidence(
	request: HandoffRequest,
	env: Record<string, string | undefined>
) {
	const stem = partStem(request.part);
	const dir = join(evidenceRoot(request.root, env), request.item, stem);
	await rm(dir, { recursive: true, force: true });
	await mkdir(dir, { recursive: true });
	await Promise.all([
		writePictures(request, dir, stem),
		writeBrief(request, dir),
		writeDiff(request, dir),
		writeFile(join(dir, 'failure.json'), JSON.stringify(record(request), null, 2))
	]);
	return dir;
}

function record({ item, build, plan, part, sort }: HandoffRequest) {
	const { name, component, kind, target, test, registered, checkpoint, stages } = part;
	return {
		...{ item, plan: plan.name, folder: plan.folder, name, component, kind, target, test },
		...{ model: build.codeModel, turns: turnsSpent(part), judge: build.judge?.hash },
		// Who wrote each round, when the fallback coder took one: `model` is the build's coder.
		...{ coders: roundCoders(stages) },
		...{ registered, checkpoint, sort, stages }
	};
}

async function writePictures(
	{ root, build, plan, part }: HandoffRequest,
	dir: string,
	stem: string
) {
	const tested = build.judge?.out ?? dir;
	const parts = [{ name: part.name, kind: part.kind, image: part.image, stem }];
	const [band] = await readSheetBands({ plan: join(root, plan.folder), tested, parts });
	const save = async (name: string, shown?: SheetPicture) => {
		if (shown) await writeFile(join(dir, name), Buffer.from(shown.src.split(',')[1], 'base64'));
	};
	await save('design.png', band.design);
	await save('built.png', band.built);
	if (build.judge)
		await copyFile(join(tested, `${stem}.json`), join(dir, 'verdict.json')).catch(() => undefined);
}

async function writeBrief({ task }: HandoffRequest, dir: string) {
	if (task?.instructions) await writeFile(join(dir, 'brief.md'), task.instructions);
	if (task?.wantedContract)
		await writeFile(join(dir, 'contract.json'), JSON.stringify(task.wantedContract, null, 2));
}

async function writeDiff({ root, part }: HandoffRequest, dir: string) {
	if (!part.registered || !part.checkpoint) return;
	const range = [part.registered, part.checkpoint, '--', part.target, part.test];
	const diff = await new GitAdapter(root).run(['diff', ...range]).catch(() => undefined);
	if (diff !== undefined) await writeFile(join(dir, 'worker.diff'), diff);
}

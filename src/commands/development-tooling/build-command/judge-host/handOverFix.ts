// @harness-uid u_kw7hf3onif
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../../core/errors';
import type { JudgeScope } from '../buildLookGate.types';
import type { BuildJudge, PublishedPlan } from '../buildTask.types';
import { commitPaths } from '../landBuiltParts';
import { readPageDesign } from '../pageDesignManifest';
import { partTesterHash } from '../part-tester/partTesterHash';
import type { JudgeAway, JudgeResult } from './judgeHost.types';
import { runOnJudgeHost } from './runOnJudgeHost';

/** The file the judging host runs to fix a build's judge. */
export const judgeFixEntry =
	'src/commands/development-tooling/build-command/judge-host/judgeFixEntry.ts';

const fixMs = 580_000;

/** What the host answers: the judge it fixed and the files it committed, or why it refused. */
export interface FixAnswer {
	judge?: BuildJudge;
	files?: string[];
	refused?: string;
}

/** The approved design the rows are read from may lie on no branch the tree has: send it too. */
const designCommits = (root: string, name: string) =>
	readPageDesign(root, name).then(
		(design) => [design.revision],
		() => []
	);

async function askHost(away: JudgeAway, root: string, plan: PublishedPlan, scope: JudgeScope) {
	const inputs = await mkdtemp(join(tmpdir(), 'judge-inputs-'));
	try {
		await writeFile(join(inputs, 'request.json'), JSON.stringify({ plan, scope }));
		const command = `bun run ${judgeFixEntry} "$run/in/request.json" "$run/result" >&2`;
		const commits = await designCommits(root, plan.name);
		return await runOnJudgeHost(away, root, { inputs, command, commits, timeoutMs: fixMs });
	} finally {
		await rm(inputs, { recursive: true, force: true });
	}
}

/** Take the files the host committed into this tree and commit them as it did. */
async function adopt(result: JudgeResult, root: string, plan: PublishedPlan, files: string[]) {
	for (const path of files)
		await cp(join(result.folder, 'files', path), join(root, path), { recursive: true });
	await commitPaths(new GitAdapter(root), `chore: fix the part rows of ${plan.name}`, files);
}

/**
 * Fix a build's judge on the judging host: the design's look is read, the rows are written and
 * the tester's browser is started there, so rows and built parts are measured by one renderer.
 * The rows come back into this tree, and their hash here must be the one fixed there.
 */
export async function handOverFix(
	away: JudgeAway,
	root: string,
	plan: PublishedPlan,
	scope: JudgeScope
): Promise<BuildJudge | undefined> {
	const result = await askHost(away, root, plan, scope);
	try {
		const text = await readFile(join(result.folder, 'answer.json'), 'utf8');
		const { judge, files = [], refused } = JSON.parse(text) as FixAnswer;
		if (refused !== undefined) throw new ExpectedCliError(refused);
		if (!judge) return undefined;
		await adopt(result, root, plan, files);
		if ((await partTesterHash(root, judge.rows)) !== judge.hash)
			throw new ExpectedCliError(
				`The rows or the tester here differ from the ones ${away.host} fixed.`
			);
		const out = join(root, '.cache/harness/part-tester', plan.name, basename(plan.folder));
		await mkdir(out, { recursive: true });
		const said = `judge fixed on ${away.host}, handed over from ${away.from}`;
		process.stderr.write(`${said}\n`);
		// The libraries of a host are its own: each check handed there names them again.
		const { rows, hash, notes = [] } = judge;
		return { rows, hash, out, notes: [...notes, said] };
	} finally {
		await result.remove();
	}
}

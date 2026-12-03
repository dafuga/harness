// @harness-uid u_kw7hf3onif
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { BuildRows, PartRows } from '../buildPartRows.types';
import type { BuildPartKind } from '../buildTask.types';
import { judgePart } from './judgePart';
import { openPartPage } from './partPage';
import { partReportLines } from './partReport';
import { partSightScript } from './partSightScript';
import { partTesterHash } from './partTesterHash';
import { partTesterProject } from './partTesterProject';
import type { CheckFlags, PartJudgeInput } from './partTester.types';
import { openPartRenderer } from './renderPart';
import { workerTestArgv } from './workerTestArgv';

const text = { type: 'string' } as const;
const options = {
	...{ part: text, kind: text, target: text, rows: text, hash: text, test: text },
	...{ props: text, out: text, stem: text, libs: text }
};

/**
 * The check of one part task, run in the task's working folder at the worker's files: the
 * part's own test, then the build's shared tester against the rows the build fixed. Only this
 * verdict lets a part pass. By hand, leave out --hash and --test and give --props to try a part.
 */
export async function partTesterCheck(argv: string[], repo = process.cwd()): Promise<number> {
	const { values } = parseArgs({ args: argv, options });
	const { part, target, rows, hash, test } = values;
	if (!part || !target || !rows) return refuse('Give --part, --target and --rows.');
	if (hash && (await partTesterHash(repo, rows)) !== hash)
		return refuse('The rows or the tester differ from the ones the build fixed.');
	if (test && !ownTestPasses(test, repo)) return 1;
	const fixed = JSON.parse(await readFile(resolve(repo, rows), 'utf8')) as BuildRows;
	const wanted = fixed.parts.find((row) => row.part === part);
	if (!wanted) return refuse(`The fixed rows name no part "${part}".`);
	return verdict({ ...values, target }, wanted, repo);
}

/** Judge the part, keep the report beside its screenshots and print it for the retry. */
async function verdict(values: CheckFlags & { target: string }, rows: PartRows, repo: string) {
	const { target, libs } = values;
	const out = values.out ?? join(repo, '.cache/harness/part-tester/out');
	const stem = values.stem ?? basename(target).replace(/\.[^.]+$/, '');
	const file = join(out, `${stem}.json`);
	await mkdir(out, { recursive: true });
	// A verdict left by an earlier round must not be read as this round's.
	await rm(file, { force: true });
	const kind = (values.kind ?? 'component') as BuildPartKind;
	const props = values.props && JSON.parse(await readFile(values.props, 'utf8'));
	const report = await judged({ repo, kind, target, rows, props, out, stem }, libs);
	await writeFile(file, JSON.stringify(report, null, '\t') + '\n');
	console.log(partReportLines(report, file).join('\n'));
	return report.verdict === 'pass' ? 0 : 1;
}

/** Open the tester's own Vite and Chromium for one part, and close both whatever happens. */
async function judged(input: PartJudgeInput, libs?: string) {
	const renderer = await openPartRenderer(input.repo, partTesterProject(input.target));
	try {
		const page = await openPartPage(await partSightScript(), libs);
		try {
			return await judgePart(input, { renderer, page });
		} finally {
			await page.close();
		}
	} finally {
		await renderer.close();
	}
}

function refuse(reason: string) {
	console.log(`PART TESTER FAIL: ${reason}`);
	return 1;
}

/** The worker's own test must pass, but passing it decides nothing. */
function ownTestPasses(test: string, cwd: string) {
	const [program, ...args] = workerTestArgv(test);
	const ran = spawnSync(program, args, { cwd, encoding: 'utf8', timeout: 240_000 });
	if (ran.status === 0) return true;
	console.log(((ran.stdout ?? '') + '\n' + (ran.stderr ?? '')).trim().slice(-3000));
	console.log(`PART TESTER FAIL: the part's own test ${test} did not pass.`);
	return false;
}

if (import.meta.main) process.exit(await partTesterCheck(process.argv.slice(2)));

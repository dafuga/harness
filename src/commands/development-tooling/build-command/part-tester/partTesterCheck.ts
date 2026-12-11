// @harness-uid u_kw7hf3onif
import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../../../../core/errors';
import type { BuildRows } from '../buildPartRows.types';
import { isFrameSlotSource } from '../buildOwnRows';
import { handOverPart } from '../judge-host/handOverPart';
import { judgeAway, judgeCapture } from '../judge-host/judgePlace';
import { judgePart } from './judgePart';
import { eyeReviewTime } from './partCheckTime';
import { askedKind } from './partContainer';
import { askedLayouts } from './partLayoutUse';
import { eyeReviewAsked, eyeReviewerFrom } from './partEyeMock';
import { passAllowance } from './partEyePass';
import { eyePhonePort, phonePairFiles } from './partEyePhone';
import { eyeTier } from './partEyeTier';
import { openPartPage } from './partPage';
import { askedCrop, unjudgedPicture } from './partPicture';
import { askedReused } from './partOwnRows';
import { partReportLines } from './partReport';
import { darkInput, judgeThemes } from './partThemes';
import type { ReviewContext, Used } from './partThemes.types';
import { scaffoldFailures } from './partScaffold';
import { partSightScript } from './partSightScript';
import { partTesterEntry, partTesterHash } from './partTesterHash';
import { partTextMode } from './pictureTextMode';
import { lookReason } from './partUnread';
import { partTesterProject } from './partTesterProject';
import type { CheckFlags, PartJudgeInput, PartReport, RowFailure } from './partTester.types';
import type { Asked } from './partTesterCheck.types';
import { composeFailures } from './partUses';
import { openPartRenderer } from './renderPart';
import { workerTestArgv } from './workerTestArgv';

const text = { type: 'string' } as const;
const options = {
	...{ part: text, kind: text, target: text, rows: text, hash: text, test: text },
	...{ props: text, out: text, stem: text, libs: text, scaffold: text, layouts: text },
	...{ 'eye-model': text, 'eye-disputed': text, 'eye-pass': text, reused: text },
	selftest: { type: 'boolean' },
	uses: { type: 'string', multiple: true }
} as const;

/**
 * The check of one part task, run in the task's working folder at the worker's files: the
 * part's own test, then the build's shared tester against the rows the build fixed. Only this
 * verdict lets a part pass. --uses names the built parts the plan composes it from, comma-separated.
 * --layouts names the shared layout parts it must use and may draw no copy of, as JSON pairs of
 * plan name and file. The built part is pictured and held against the design crop its fixed rows name; a part tried
 * by hand is held against the crop named as the stem, when one lies beside the rows. By hand,
 * leave out --hash and --test and give --props to try a part. --selftest only starts the browser.
 * When --eye-model names a reviewer as model[:effort], as every build does, a fail of visual
 * rows only goes to that eye review before it counts: it judges the design crop beside the
 * built picture blind, without the failed rows. --eye-disputed asks for the review again; it
 * is Claude Haiku at max effort too. Without either the verdict is tier 1 alone. --eye-pass N
 * lets the check take up to N blind looks, in all, at a part tier 1 passed: a look that finds a
 * clear difference fails it. --reused marks a component the build takes
 * from the shared list as it is, and names as a JSON list the parts above it that are judged in
 * full: it is judged on its own rows, and the content rows those parts hold are left to them.
 * Where `harness.build.json` names a judging host and this is another computer, the part's own
 * test runs here and the judging is handed to that host: no other computer judges a picture.
 */
export async function partTesterCheck(argv: string[], repo = process.cwd()): Promise<number> {
	const { values } = parseArgs({ args: argv, options });
	const { part, target, rows, hash, test } = values;
	if (values.selftest) return selftest(values.libs);
	if (!part || !target || !rows) return refuse('Give --part, --target and --rows.');
	if (hash && (await partTesterHash(repo, rows)) !== hash)
		return refuse('The rows or the tester differ from the ones the build fixed.');
	if (test && !ownTestPasses(test, repo)) return 1;
	return placed({ ...values, part, target, rows }, repo);
}

/** Judge here, or hand the judging to the host the project names when this is another computer. */
async function placed(values: Asked, repo: string) {
	try {
		const away = judgeAway(repo);
		if (!away) return await verdict(values, repo);
		return await handOverPart(away, repo, partTesterEntry, { ...values });
	} catch (error) {
		if (!(error instanceof ExpectedCliError)) throw error;
		return refuse(error.message);
	}
}

/** Judge the part in each theme and size, keep the report beside its screenshots and print it. */
async function verdict(values: Asked, repo: string) {
	const { target, libs } = values;
	const fixed = JSON.parse(await readFile(resolve(repo, values.rows), 'utf8')) as BuildRows;
	const rows = fixed.parts.find((row) => row.part === values.part);
	if (!rows) return refuse(`The fixed rows name no part "${values.part}".`);
	const out = values.out ?? join(repo, '.cache/harness/part-tester/out');
	const stem = values.stem ?? basename(target).replace(/\.[^.]+$/, '');
	const file = join(out, `${stem}.json`);
	await mkdir(out, { recursive: true });
	// A verdict left by an earlier round must not be read as this round's.
	await rm(file, { force: true });
	const { kind, layout } = askedKind(values.kind);
	const props = values.props && JSON.parse(await readFile(values.props, 'utf8'));
	const { viewport, pageName } = fixed;
	const look = lookReason(fixed);
	const plan = resolve(repo, dirname(values.rows));
	const picture = askedCrop(plan, rows, stem);
	const layouts = askedLayouts(values.layouts, fixed);
	const reused = askedReused(values.reused, fixed, rows.part);
	const targetSource = await readFile(resolve(repo, target), 'utf8').catch(() => '');
	const frameSlot = isFrameSlotSource(targetSource);
	const shown = { rows, props, out, stem, look, viewport, picture, layouts, pageName, reused };
	const light = { repo, kind, layout, target, frameSlot, ...shown };
	const dark = darkInput(light, fixed, { flags: values, folder: plan });
	// Read before the renderer starts: its tools change the environment of this process.
	const captured = judgeCapture();
	const source = await sourceFailures({ ...values, layouts }, repo);
	// One allowance of blind looks at passing parts for the whole check, both themes drawing on it.
	const review = { repo, plan, values, source, pass: passAllowance(values['eye-pass']) };
	const ports = {
		judge: (input: PartJudgeInput) => judged(input, libs),
		review: (report: PartReport, input: PartJudgeInput) => reviewed(report, input, review)
	};
	const asked = { light, ...(dark ? { dark } : {}), why: fixed };
	const report: PartReport = { ...(await judgeThemes(asked, ports)), captured };
	await writeFile(file, JSON.stringify(report, null, '\t') + '\n');
	console.log([...partReportLines(report, file), ...unjudgedPicture(report, picture)].join('\n'));
	return report.verdict === 'pass' ? 0 : 1;
}

/** Rows cannot tell a planned part from a copy of it drawn inline: the source can. */
async function sourceFailures(
	{ target, uses, scaffold, layouts }: Pick<CheckFlags, 'uses' | 'scaffold'> & Used,
	repo: string
): Promise<RowFailure[]> {
	const source = await readFile(resolve(repo, target), 'utf8').catch(() => '');
	const shared = layouts.map((used) => used.target);
	return [
		...composeFailures(source, target, usedFiles(uses), shared),
		// A part that began as the project's scaffold keeps it: the registry's rule, before landing.
		...scaffoldFailures(source, target, scaffold)
	];
}

/**
 * What the check adds to one theme's verdict: the source rules, once, to the light one; then
 * tier 2, where a fail of visual rows only is shown to the eye reviewer and what it holds real
 * fails.
 */
async function reviewed(report: PartReport, input: PartJudgeInput, context: ReviewContext) {
	const { repo, plan, values, source, pass } = context;
	if (!input.theme) report.failures.push(...source);
	if (report.failures.length) report.verdict = 'fail';
	const ask = { model: values['eye-model'], disputed: values['eye-disputed'] };
	if (!eyeReviewAsked(ask, process.env)) return;
	// The page's review has longer than a small part's: it is of the whole artboard.
	const reviewer = () => eyeReviewerFrom(ask, process.env, repo, eyeReviewTime(input.kind));
	// Rows measured at the phone size are judged on the phone artboard beside the phone render.
	const into = phonePairFiles(input.out, input.stem);
	const pair = { plan, rows: input.rows, into, theme: input.theme };
	const phone = await eyePhonePort(report, pair);
	await eyeTier(report, {
		...{ reviewer, cache: join(input.out, 'eye-review'), ...phone },
		...(pass ? { pass } : {})
	});
}

/** The files --uses names: the build gives them all in one comma-separated argument. */
const usedFiles = (uses: string[] = []) => uses.flatMap((list) => list.split(',')).filter(Boolean);

/** Before a build spends anything: can this host start the browser the tester judges in? */
async function selftest(libs?: string) {
	try {
		await (await openPartPage(await partSightScript(), libs)).close();
		return 0;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		return refuse(`Chromium did not start: ${reason.split('\n').slice(0, 3).join(' ')}`);
	}
}

/** Open the tester's own Vite and Chromium for one part, and close both whatever happens. */
async function judged(input: PartJudgeInput, libs?: string) {
	const renderer = await openPartRenderer(input.repo, partTesterProject(input.target, input.repo));
	try {
		const page = await openPartPage(await partSightScript(), libs, await partTextMode(input));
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

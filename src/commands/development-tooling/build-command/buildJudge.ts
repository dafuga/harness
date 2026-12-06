// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { contractGate } from './buildGateScope';
import { handOverFix } from './judge-host/handOverFix';
import { judgeAway, judgeCapture } from './judge-host/judgePlace';
import type { JudgeScope } from './buildLookGate.types';
import { partFactFiles } from './buildPartFacts';
import { withCrops } from './buildPartCrops';
import { withInnerContent } from './buildPartInner';
import { readLayoutBoards, saveLayoutBoards } from './buildLayoutBoards';
import { judgedPlan } from './buildLayoutPlan';
import { onBoard } from './buildLayoutSlot';
import { withDesignLooks } from './buildPartLooks';
import { buildPartRows } from './buildPartRows';
import { withUnshownUses } from './buildPartUses';
import { partStem } from './buildTaskInput';
import { readDesignLooks } from './designLook';
import { readPhoneDesign, withPhone } from './designPhone';
import { artboardPicture } from './designRender';
import { readDesignViewport } from './designViewport';
import { commitPaths } from './landBuiltParts';
import { mockTaskRunner } from './mockTaskRunner';
import { partReportSummary } from './part-tester/partReport';
import { partTesterEntry, partTesterFolder, partTesterHash } from './part-tester/partTesterHash';
import { withThemeColours } from './buildThemeTokens';
import type { PartReport } from './part-tester/partTester.types';
import type { BuildJudge, BuildPart, PublishedPlan } from './buildTask.types';

const run = promisify(execFile);
const box = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
const check = z.object({
	visual: z.array(
		z.object({ name: z.string(), image: z.string().nullish(), elementIds: z.array(z.string()) })
	)
});
const elements = z.array(
	z.object({
		...{ id: z.string(), parent: z.string(), tag: z.string() },
		...{ role: z.string(), label: z.string(), text: z.string(), rect: box },
		placeholder: z.string().optional()
	})
);

async function planJson<T>(root: string, plan: PublishedPlan, name: string, schema: z.ZodType<T>) {
	const text = await readFile(join(root, plan.folder, name), 'utf8').catch(() => undefined);
	const parsed = text === undefined ? undefined : schema.safeParse(JSON.parse(text));
	return parsed?.success ? parsed.data : undefined;
}

const designLooksOf = (root: string, plan: PublishedPlan, tree: z.infer<typeof elements>) =>
	readDesignLooks(root, plan.name, tree, {
		folder: plan.folder,
		designRevision: plan.designRevision
	});

/** The plan's crops and design tree; none without them, or in a project without the tester. */
async function judgedTree(root: string, plan: PublishedPlan) {
	// The tester's files live in the built project; a project without them keeps its own tests.
	if (!existsSync(join(root, partTesterFolder))) return undefined;
	const crops = await planJson(root, plan, 'check.json', check);
	const tree = await planJson(root, plan, 'elements.json', elements);
	return crops && tree ? { crops, tree } : undefined;
}

/**
 * Before the first task: read every part's rows from the plan by script, and how the approved
 * artboard draws them, commit them beside the plan and hash them with the tester. A plan without
 * a design tree gets no judge. A look that was not read stops the build here, before rows are
 * fixed or a worker is paid: a part without its look can never pass. A MOCK rehearsal stops at
 * the same place, then keeps each part's own test as its check, for its worker writes no part.
 * So does a colour the design draws that no token of the app's theme has (`target` names the
 * project whose theme it is): a worker cannot match it without a literal colour. And so does a
 * part without its design picture: nothing could prove it. The gates run in the order of what
 * each needs: the look first (nothing else is known without it), then the colours (named from
 * the styles that were read), then the pictures (a file each). The rows carry the record of
 * what was read; the tester passes no part of rows without it. A build of selected parts
 * (`scope.parts`) is gated on them and on the parts they use; what the gates find in the parts
 * left out is noted on the judge, and the rows are fixed for every part all the same. Away from
 * the judging host the project names, all of this is done there and its commit taken over.
 */
export async function fixBuildJudge(
	root: string,
	saved: PublishedPlan,
	env = process.env,
	scope: JudgeScope = {}
): Promise<BuildJudge | undefined> {
	// The shared layout parts are judged with the rest, less those drawn behind this page only.
	const plan = judgedPlan(saved);
	const drawn = await judgedTree(root, plan);
	if (!drawn) return undefined;
	const { crops, tree } = drawn;
	// The rows are measured by the renderer that judges the parts: away from the judging host, there.
	const away = judgeAway(root, env);
	if (away) return handOverFix(away, root, saved, scope);
	// Read before any rendering: its tools change the environment of this process.
	const captured = judgeCapture(env);
	const { main, shared, data } = plan;
	// A layout part of another artboard (a phone tab bar) is read from that artboard, at its size.
	const boards = await readLayoutBoards(root, plan);
	const read = { main, shared, data, visual: crops.visual, elements: tree, boards };
	const base = withUnshownUses(buildPartRows(read), read);
	// The plan holds rectangles only: how each element looks is read again from the artboard.
	const design = await designLooksOf(root, plan, tree);
	// Each colour is named as the app theme's token of that value: a worker writes no literal.
	const tokens = 'tokens' in design ? design.tokens : undefined;
	const named = await withThemeColours(
		withDesignLooks(base, read, design),
		root,
		scope.target,
		tokens
	);
	// The page has no crop of its own: it is held against the whole artboard where its rows lie.
	const cropped = new Set(crops.visual.filter((crop) => crop.elementIds.length).map((c) => c.name));
	const pages = main.filter((part) => !part.usedBy.length && !cropped.has(part.name));
	// Each part is held against its design picture, or marked with why it has none.
	const held = (image: string) => existsSync(join(root, plan.folder, image));
	const pictured = withCrops(named, await picturedParts(root, plan, pages), held, tree);
	// A crop tells what no element box does: where the content of a painted box sits inside it.
	const looked = await withInnerContent(pictured, join(root, plan.folder));
	const { block, said } = contractGate(looked, plan, scope.parts);
	if (block) throw new ExpectedCliError(block);
	if (mockTaskRunner([], env)) return undefined;
	// At the phone size the page is the phone artboard, read whole; each section is its share
	// of that artboard and is judged on it before the page.
	const phoned = withPhone(
		looked,
		pages.map((part) => part.name),
		await readPhoneDesign(root, plan.name),
		phoneJudgeParts(main, shared, pages)
	);
	// A built part is pictured in a page of the size the plan measured the design at.
	const viewport = await readDesignViewport(root, plan);
	const fixed = { ...phoned, pageName: plan.name, viewport, captured };
	const rows = await commitJudgeOutputs(root, plan, fixed, boards);
	const out = join(root, '.cache/harness/part-tester', plan.name, basename(plan.folder));
	await mkdir(out, { recursive: true });
	const libs = env.LD_LIBRARY_PATH;
	await testerStarts(root, env, libs);
	return { rows, hash: await partTesterHash(root, rows), out, ...(libs ? { libs } : {}), ...said };
}

/** Write and commit fixed part rows, part facts and secondary layout board files. */
async function commitJudgeOutputs(
	root: string,
	plan: PublishedPlan,
	fixed: ReturnType<typeof withPhone> & {
		pageName: string;
		viewport: Awaited<ReturnType<typeof readDesignViewport>>;
		captured: ReturnType<typeof judgeCapture>;
	},
	boards: Awaited<ReturnType<typeof readLayoutBoards>>
) {
	const rows = `${plan.folder}/part-rows.json`;
	await writeFile(join(root, rows), JSON.stringify(fixed, null, '\t') + '\n');
	// The same facts in the words of a brief: a brief too long for the task queue names its file.
	const facts = partFactFiles(plan, fixed);
	await mkdir(join(root, plan.folder, 'part-facts'), { recursive: true });
	await Promise.all(facts.map((file) => writeFile(join(root, file.path), file.text)));
	const kept = await saveLayoutBoards(root, plan.folder, boards);
	const paths = [rows, ...facts.map((file) => file.path), ...kept];
	await commitPaths(new GitAdapter(root), `chore: fix the part rows of ${plan.name}`, paths);
	return rows;
}

/** Primary-artboard sections and shared non-backdrop layouts that share the phone artboard. */
export const phoneJudgeParts = (
	main: PublishedPlan['main'],
	shared: PublishedPlan['shared'],
	pages: PublishedPlan['main']
) => [
	...main.filter((part) => !pages.includes(part)),
	...shared.filter((part) => part.kind === 'layout' && !part.backdrop && !onBoard(part))
];

/** The planned parts with the picture each is held against: a page without one, the whole artboard's. */
async function picturedParts(root: string, plan: PublishedPlan, pages: PublishedPlan['main']) {
	const whole = await artboardPicture(root, plan.folder);
	return [...plan.main, ...plan.shared].map((part) =>
		pages.includes(part) && !part.image ? { ...part, image: whole } : part
	);
}

/**
 * A tester that cannot start its browser would fail every part after its paid turn. Start it
 * once first, with only what a task check is given: the library folder arrives as a flag.
 */
async function testerStarts(root: string, env: Record<string, string | undefined>, libs?: string) {
	const argv = ['run', partTesterEntry, '--selftest', ...(libs ? ['--libs', libs] : [])];
	const given = { PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR };
	await run('bun', argv, { cwd: root, env: given, timeout: 120_000 }).catch(
		(error: { stdout?: string; message: string }) => {
			const reason = (error.stdout?.trim() ? error.stdout : error.message).trim().slice(-600);
			throw new ExpectedCliError(`The shared part tester cannot run on this computer. ${reason}`);
		}
	);
}

/** Where the tester leaves a part's report: a folder named by the plan run, not by the build. */
const reportFile = (judge: BuildJudge, part: BuildPart) =>
	join(judge.out, `${partStem(part)}.json`);

/**
 * Drop the report an earlier build of the same plan run left for a part. Its pictures stay:
 * without a report nothing reads them.
 */
export const forgetVerdict = (judge: BuildJudge, part: BuildPart) =>
	rm(reportFile(judge, part), { force: true });

/** The tester's own words on a part, from the report it left outside the task folder. */
export async function judgeVerdict(judge: BuildJudge, part: BuildPart) {
	const text = await readFile(reportFile(judge, part), 'utf8').catch(() => undefined);
	return text === undefined ? undefined : partReportSummary(JSON.parse(text) as PartReport);
}

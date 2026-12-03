// @harness-uid u_kw7hf3onif
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { z } from 'zod';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { buildPartRows } from './buildPartRows';
import { partStem } from './buildTaskInput';
import { commitPaths } from './landBuiltParts';
import { partReportSummary } from './part-tester/partReport';
import { partTesterHash } from './part-tester/partTesterHash';
import type { PartReport } from './part-tester/partTester.types';
import type { BuildJudge, BuildPart, PublishedPlan } from './buildTask.types';

const box = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
const check = z.object({
	visual: z.array(
		z.object({ name: z.string(), image: z.string().nullish(), elementIds: z.array(z.string()) })
	)
});
const elements = z.array(
	z.object({
		...{ id: z.string(), parent: z.string(), tag: z.string() },
		...{ role: z.string(), label: z.string(), text: z.string(), rect: box }
	})
);

async function planJson<T>(root: string, plan: PublishedPlan, name: string, schema: z.ZodType<T>) {
	const text = await readFile(join(root, plan.folder, name), 'utf8').catch(() => undefined);
	const parsed = text === undefined ? undefined : schema.safeParse(JSON.parse(text));
	return parsed?.success ? parsed.data : undefined;
}

/**
 * Before the first task: read every part's rows from the plan by script, commit them beside the
 * plan and hash them with the tester. A plan without a design tree gets no judge.
 */
export async function fixBuildJudge(
	root: string,
	plan: PublishedPlan,
	env = process.env
): Promise<BuildJudge | undefined> {
	const crops = await planJson(root, plan, 'check.json', check);
	const tree = await planJson(root, plan, 'elements.json', elements);
	if (!crops || !tree) return undefined;
	const { main, shared, data } = plan;
	const fixed = buildPartRows({ main, shared, data, visual: crops.visual, elements: tree });
	const rows = `${plan.folder}/part-rows.json`;
	await writeFile(join(root, rows), JSON.stringify(fixed, null, '\t') + '\n');
	await commitPaths(new GitAdapter(root), `chore: fix the part rows of ${plan.name}`, [rows]);
	const out = join(root, '.cache/harness/part-tester', plan.name, basename(plan.folder));
	await mkdir(out, { recursive: true });
	const libs = env.LD_LIBRARY_PATH;
	return { rows, hash: await partTesterHash(root, rows), out, ...(libs ? { libs } : {}) };
}

/** The tester's own words on a part, from the report it left outside the task folder. */
export async function judgeVerdict(judge: BuildJudge, part: BuildPart) {
	const text = await readFile(join(judge.out, `${partStem(part)}.json`), 'utf8').catch(
		() => undefined
	);
	return text === undefined ? undefined : partReportSummary(JSON.parse(text) as PartReport);
}

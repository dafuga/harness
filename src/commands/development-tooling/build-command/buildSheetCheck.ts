// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { droppedRole } from './buildLayoutSlot';
import { sheetRounds, writeBuildSheet } from './buildSheet';
import type { SheetPartName } from './buildSheet.types';
import type { BuildPartKind, TaskBuildStage } from './buildTask.types';

const text = { type: 'string' } as const;
const options = {
	...{ plan: text, tested: text, receipt: text, out: text, libs: text },
	'only-tested': { type: 'boolean' }
} as const;
const stemOf = (file: string) => basename(file).replace(/\.[^.]+$/, '');

async function json(file: string): Promise<unknown> {
	const read = await readFile(file, 'utf8').catch(() => undefined);
	try {
		return read === undefined ? undefined : JSON.parse(read);
	} catch {
		return undefined;
	}
}

/** The part each verdict file in the tester folder names, by the stem of that file. */
async function testedParts(tested: string) {
	const files = (await readdir(tested).catch(() => [] as string[])).filter((name) =>
		name.endsWith('.json')
	);
	const parts = new Map<string, string>();
	for (const file of files.sort()) {
		const part = ((await json(join(tested, file))) as { part?: unknown } | undefined)?.part;
		if (typeof part === 'string') parts.set(part, stemOf(file));
	}
	return parts;
}

/** The plan's layout rows the build makes: a top bar is dropped and has no band. */
const kept = (layout: unknown) =>
	(Array.isArray(layout) ? (layout as Record<string, unknown>[]) : []).filter(
		(row) => row?.layoutRole !== droppedRole
	);

/** Each part's rows in a build receipt file, by the part's name; a file that is no receipt throws. */
async function receiptRows(file: string) {
	const receipt = (await json(file)) as { taskBuild?: { parts?: unknown } } | undefined;
	const parts = receipt?.taskBuild?.parts;
	if (!Array.isArray(parts)) throw new Error(`${file} is no build receipt: it lists no parts.`);
	const rows = (part: { stages?: unknown }) => (Array.isArray(part.stages) ? part.stages : []);
	return new Map<string, TaskBuildStage[]>(parts.map((part) => [part.name, rows(part)]));
}

/**
 * The parts of a finished build, read from what it left: the plan run names them with their
 * crops; a part the plan shows no crop of is found by the name its verdict file gives. With the
 * build's receipt file, each part also says who wrote its rounds and whether all of them failed.
 */
export async function planSheetParts(
	plan: string,
	tested: string,
	onlyTested = false,
	receipt?: string
): Promise<SheetPartName[]> {
	const run = (await json(join(plan, 'run.json'))) as { result?: Record<string, unknown> };
	const tests = await testedParts(tested);
	const rows = (list: unknown, kind: (used: boolean) => BuildPartKind) =>
		(Array.isArray(list) ? (list as Record<string, unknown>[]) : [])
			.filter((row) => typeof row?.name === 'string')
			.map((row) => {
				const name = row.name as string;
				const image = typeof row.image === 'string' ? row.image : null;
				const used = Array.isArray(row.usedBy) && row.usedBy.length > 0;
				const stem = image ? stemOf(image) : (tests.get(name) ?? name);
				return { name, kind: kind(used), image, stem };
			});
	const planned = [
		...rows(kept(run?.result?.layout), () => 'layout'),
		...rows(run?.result?.shared, () => 'component'),
		...rows(run?.result?.main, (used) => (used ? 'section' : 'page'))
	];
	// A verdict of a part the plan run does not name is still shown: the tester judged it.
	const extra = [...tests]
		.filter(([name]) => !planned.some((part) => part.name === name))
		.map(([name, stem]) => ({ name, kind: 'component' as const, stem }));
	// A tester folder may hold some parts only: --only-tested leaves the others off the sheet.
	const judged = (part: SheetPartName) => existsSync(join(tested, `${part.stem}.json`));
	const shown = [...planned, ...extra].filter((part) => !onlyTested || judged(part));
	if (!receipt) return shown;
	const told = await receiptRows(receipt);
	return shown.map((part) => ({ ...part, ...sheetRounds(told.get(part.name) ?? []) }));
}

/**
 * The design | built sheet of a build that already ran, from its plan run folder and its tester
 * output folder: nothing is built, tested or rendered again but the sheet itself. With
 * --only-tested the sheet holds only the parts the tester folder has a verdict for. With
 * --receipt <build.json> a part whose worker rounds all failed is marked failed, not untested.
 */
export async function buildSheetCheck(argv: string[], root = process.cwd()): Promise<number> {
	const { values } = parseArgs({ args: argv, options });
	if (!values.plan || !values.tested) {
		console.log('BUILD SHEET FAIL: give --plan <plan run folder> and --tested <tester folder>.');
		return 1;
	}
	const [plan, tested] = [resolve(root, values.plan), resolve(root, values.tested)];
	const receipt = values.receipt ? resolve(root, values.receipt) : undefined;
	const out = resolve(root, values.out ?? join(tested, 'sheet.png'));
	const title = basename(resolve(plan, '..'));
	const libs = values.libs ? { libs: values.libs } : {};
	try {
		const parts = await planSheetParts(plan, tested, values['only-tested'], receipt);
		if (!parts.length) {
			console.log(`BUILD SHEET FAIL: ${plan} and ${tested} name no part.`);
			return 1;
		}
		console.log(await writeBuildSheet({ title, root, plan, tested, parts, out, ...libs }));
		return 0;
	} catch (error) {
		const reason = error instanceof Error ? error.message : String(error);
		console.log(`BUILD SHEET FAIL: ${reason.split('\n').slice(0, 3).join(' ')}`);
		return 1;
	}
}

if (import.meta.main) process.exit(await buildSheetCheck(process.argv.slice(2)));

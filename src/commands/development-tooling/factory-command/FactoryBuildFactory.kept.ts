import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { z } from 'zod';
import { chooseKept } from '@dafuga01/factory-runtime/modules/chooseKept';
import type { KeepRecord } from '@dafuga01/factory-runtime/modules/chooseKept.types';
import type { FactoryPlannedPart } from './factoryPlan.types';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
/** Reads one file of the project; undefined when it is not there. */
type ReadFile = (path: string) => string | undefined;
const text = z.string();
const recordSchema = z.object({ id: text, status: text, promise: text, result: text });
const receiptSchema = z.object({
	steps: z.array(z.object({ stepId: text, status: text }))
});
const choose = chooseKept({ rerunDependents: false });

const onDisk: ReadFile = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined);
const codeFile = (outDir: string, id: string) => join(outDir, 'steps', id, `${id}.ts`);

/** What a step must do: its plan text, its rows and its exact cases. */
function promiseOf(part: FactoryPlannedPart, outDir: string, read: ReadFile) {
	const cases = read(join(outDir, 'steps', part.stepId, 'judge-cases.json')) ?? '';
	const { contract, judgeRows, dependsOn } = part;
	return hash(JSON.stringify([contract, judgeRows, dependsOn, cases]));
}

function readJson<T>(schema: z.ZodType<T>, source: string | undefined): T | undefined {
	if (source === undefined) return undefined;
	try {
		return schema.safeParse(JSON.parse(source)).data;
	} catch {
		return undefined;
	}
}

const progressFile = (outDir: string) => join(outDir, 'progress.json');
const readProgress = (outDir: string) =>
	readJson(z.array(recordSchema), onDisk(progressFile(outDir))) ?? [];

/** After each step, so a build that is stopped half way keeps what it has. */
export function saveProgress(outDir: string, part: FactoryPlannedPart, status: string) {
	const code = onDisk(codeFile(outDir, part.stepId));
	const promise = promiseOf(part, outDir, onDisk);
	const record = { id: part.stepId, status, promise, result: hash(code ?? '') };
	const others = readProgress(outDir).filter(({ id }) => id !== part.stepId);
	writeFileSync(progressFile(outDir), `${JSON.stringify([...others, record], null, '\t')}\n`);
}

/** The project as it stood when the receipt was last committed. */
function atReceipt(root: string, outDir: string): ReadFile | undefined {
	const git = (...args: string[]) =>
		execFileSync('git', args, {
			cwd: root,
			encoding: 'utf8',
			maxBuffer: 64 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'ignore']
		});
	try {
		const receipt = relative(root, join(outDir, 'receipt.json'));
		const commit = git('log', '-1', '--format=%H', '--', receipt).trim();
		if (!commit) return undefined;
		return (path) => {
			try {
				return git('show', `${commit}:./${relative(root, path)}`);
			} catch {
				return undefined;
			}
		};
	} catch {
		return undefined;
	}
}

/** Steps of the committed receipt, with the plan and code they were committed with. */
function committedRecords(root: string, outDir: string, name: string): KeepRecord[] {
	const read = atReceipt(root, outDir);
	const receipt = read && readJson(receiptSchema, read(join(outDir, 'receipt.json')));
	const planFile = join(root, 'output', 'build-plans', 'factories', name, 'plan.json');
	const planSchema = z.object({ parts: z.array(z.custom<FactoryPlannedPart>()) });
	const plan = read && readJson(planSchema, read(planFile));
	if (!read || !receipt || !plan) return [];
	return receipt.steps.flatMap(({ stepId: id, status }) => {
		const part = plan.parts.find((entry) => entry.stepId === id);
		const code = read(codeFile(outDir, id));
		if (!part || code === undefined) return [];
		return [{ id, status, promise: promiseOf(part, outDir, read), result: hash(code) }];
	});
}

/** Which steps a resumed build keeps. The build still judges each kept step again. */
export async function keptSteps(
	from: { root: string; outDir: string; factoryName: string },
	parts: readonly FactoryPlannedPart[]
) {
	const { root, outDir, factoryName } = from;
	const present = (id: string) => {
		const code = onDisk(codeFile(outDir, id));
		return code === undefined ? null : hash(code);
	};
	const progress = readProgress(outDir);
	const committed = committedRecords(root, outDir, factoryName);
	// The record that describes the code standing here now is the one that counts.
	const records = parts.flatMap(({ stepId }) => {
		const own = [...progress, ...committed].filter(({ id }) => id === stepId);
		return own.find(({ result }) => result === present(stepId)) ?? own[0] ?? [];
	});
	const items = parts.map((part) => ({
		id: part.stepId,
		dependsOn: part.dependsOn,
		promise: promiseOf(part, outDir, onDisk)
	}));
	// The build judges saved code again, so later edits to it are no reason to build it again.
	const standing = (id: string) =>
		present(id) === null ? null : (records.find((record) => record.id === id)?.result ?? null);
	return choose(items, records, standing);
}

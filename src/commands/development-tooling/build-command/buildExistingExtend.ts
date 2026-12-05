// @harness-uid u_kw7hf3onif
import { judgeExistingPart } from './buildExistingPart';
import type { BuildPart, RegisteredTarget } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
const packageRoot = (target: string) => /^(packages\/[^/]+)\//.exec(target)?.[1];
const inPackage = (file: string) => file.startsWith('packages/');

/** Pure: the test a page's build adds beside a shared part's own: one file for each page. */
export function extendTest(test: string, page: string) {
	const suffix = `.${kebab(page)}`;
	if (test.includes(`${suffix}.`)) return test;
	return /\.(test|spec)\.ts$/.test(test)
		? test.replace(/\.(test|spec)\.ts$/, `${suffix}.$1.ts`)
		: `${test}${suffix}.test.ts`;
}

/**
 * An existing layout or leaf shared part becomes this page's additive edit of it: a task with
 * the edit's check, a test file of this page's own, the unit's tests in its own package
 * read-only, and cross-package callers' tests in `users`.
 */
function extend(part: BuildPart, page: string, unit: RegisteredTarget, tests: string[]) {
	const test = extendTest(part.test, page);
	const own = packageRoot(part.target);
	const existing = tests.filter((file) => file !== test && (!own || file.startsWith(`${own}/`)));
	const users = own
		? tests.filter((file) => file !== test && inPackage(file) && !file.startsWith(`${own}/`))
		: [];
	const reason = part.stages.at(-1)?.detail;
	delete part.existing;
	delete part.way;
	delete part.step;
	Object.assign(part, {
		...{ action: 'edit', extended: page, test, reason },
		...{ module: unit.module, registered: unit.commit },
		tests: { existing, users, added: [test] }
	});
}

/**
 * Whether a part the tester just judged is to be extended: one that differs. A shared component
 * the plan took from the project's list is used as it is or not at all: it stays failed with
 * what the tester measured, and only a layout part is extended for a page.
 */
const extendable = (part: BuildPart) =>
	part.stages.at(-1)?.cause === 'differs' && !(part.registry && part.kind !== 'layout');

/**
 * Register a differing shared part (layout or leaf component) and turn it into an additive edit
 * task for this page, freezing earlier tests and adding this page's example and test file.
 */
export async function extendExistingPart(run: TaskRun, part: BuildPart): Promise<boolean> {
	const { plan, ports } = run;
	const started = ports.now();
	try {
		const [unit] = await ports.registerTargets([{ target: part.target, title: part.component }]);
		extend(part, plan.name, unit, (await ports.testsOf?.(part.target)) ?? []);
		await run.save();
		return true;
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		const detail = `could not register ${part.target} to extend it for ${plan.name}: ${said.split('\n')[0]}`;
		const row = { stage: 'contracts' as const, actor: 'harness build extend', costUsd: 0 };
		return run.record(part, { ...row, result: 'fail', detail, cause: 'contract' }, started);
	}
}

/**
 * An existing layout part at the start of its wave; returns whether a worker must now write.
 * It is first judged as it is, by script: one that matches this page's design needs no task.
 * One that differs is what an earlier page built, with that page's example and size. Its file
 * is registered and the part becomes an additive edit: the worker adds this page's example and
 * variant, the edit's check keeps every earlier page's, and the tester judges it with this
 * page's example. One the tester could not judge stays as it failed.
 */
export async function settleExisting(run: TaskRun, part: BuildPart): Promise<boolean> {
	if (!part.existing) return true;
	if (run.stopped || (await judgeExistingPart(run, part))) return false;
	if (!extendable(part)) return false;
	return extendExistingPart(run, part);
}

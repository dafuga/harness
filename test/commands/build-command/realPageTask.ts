import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { newTaskBuild } from '../../../src/commands/development-tooling/build-command/buildTaskStages';
import type {
	PublishedPlan,
	TaskInputOptions
} from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { realPlanFiles, realPlanFolder } from './partTesterFixture';

const fixture = resolve('test/commands/build-command/part-tester-fixtures/page-brief.json');

/**
 * The page task of the real 36-part plan as run 122 had to queue it: the page's rows with the look
 * and phone facts the contract stage fixed, and the props scripts of its nine sections as built.
 */
export function realPageTask() {
	const { run } = realPlanFiles();
	const plan: PublishedPlan = {
		...run,
		folder: realPlanFolder,
		designRevision: 'fixture',
		approvalItem: 'sbk6zejn71',
		artboards: ['designs/lists/ListDesktop.html', 'designs/lists/ListPhone.html']
	};
	const build = newTaskBuild(
		'sbk6zejn71',
		plan,
		'packages/hub/src/routes/lists/[listId]/+page.svelte',
		{ codeModel: 'claude-haiku-5-5', intelligence: 'medium', exists: () => false }
	);
	const { rows, landed } = JSON.parse(readFileSync(fixture, 'utf8')) as Required<
		Pick<TaskInputOptions, 'rows' | 'landed'>
	>;
	const judge = { rows: `${plan.folder}/part-rows.json`, hash: 'h', out: '/out' };
	const options = { module: 'hub.page.list', landed, rows, judge };
	return { plan, build, page: build.parts.at(-1)!, options };
}

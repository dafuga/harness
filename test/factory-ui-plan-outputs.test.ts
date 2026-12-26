import { expect, test } from 'vitest';
import { uiPlanOutputs } from '../src/commands/development-tooling/factory-command/uiPlanOutputs';

const run = 'output/build-plans/Page/run-1/';

async function committed(written: string[], paths: string[]) {
	let seen: unknown;
	const host = uiPlanOutputs(async (family, _action, request) => {
		if (family === 'git.commit') seen = request.paths;
		return { ok: true };
	});
	for (const file of written) await host('filesystem.write-plan', 'write', { path: run + file });
	await host('git.commit', 'commit', { paths });
	return seen;
}

test("a commit of bare plan names resolves to this run's files only", async () => {
	const plan = ['plan.txt', 'plan.md'];
	expect(await committed([...plan, 'check.json'], plan)).toEqual(plan.map((file) => run + file));
	expect(await committed(['plan.txt'], plan)).toEqual(plan);
	expect(await committed(plan, ['plan.txt', '.env'])).toEqual(['plan.txt', '.env']);
});

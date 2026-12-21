import { createInterface } from 'node:readline';
import { createVitest } from 'vitest/node';

const file = 'scripts/shared-checks/checkUnitContracts.cases.ts';
const runner = await createVitest('test', {
	watch: false,
	config: false,
	alias: {
		$reports: process.cwd() + '/packages/reports/src',
		$lib: process.cwd() + '/packages/hub/src/lib',
		$shared: process.cwd() + '/packages/reports/src/components'
	},
	include: [file],
	reporters: [{}],
	pool: 'threads',
	poolOptions: { threads: { singleThread: true } },
	isolate: false
});
await runner.init();
const specs = await runner.globTestSpecifications([file]);
if (specs.length !== 1) throw Error('Missing generated unit tests');
async function run(ids: string[]) {
	runner.setGlobalTestNamePattern(
		new RegExp('^(?:' + ids.map((s) => s.replaceAll('.', '\\.')).join('|') + ')$')
	);
	const { testModules, unhandledErrors } = await runner.runTestSpecifications(specs);
	if (testModules.some((mod) => mod.errors().length)) throw Error('Vitest collection failed');
	if (unhandledErrors.length) throw Error('Unhandled Vitest error');
	return testModules.flatMap((mod) =>
		[...mod.children.allTests()]
			.filter((t) => ids.includes(t.name))
			.map((t) => ({
				id: t.name,
				elapsedMs: t.diagnostic()?.duration ?? 0,
				error: t.result().state === 'passed' ? undefined : 'Vitest ' + t.result().state
			}))
	);
}
const start = performance.now();
await run(['__warmup__']);
console.log(JSON.stringify({ ready: true, ms: performance.now() - start }));
for await (const line of createInterface({ input: process.stdin })) {
	const ids = JSON.parse(line) as string[];
	if (!ids.every((id) => /^[\w.-]+$/.test(id))) throw Error('Invalid unit');
	const before = performance.now();
	const results = await run(ids);
	console.log(JSON.stringify({ results, ms: performance.now() - before }));
}
await runner.close();

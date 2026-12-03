// Run under Bun by build-runtime.e2e.test.ts: a build draws its sheet in its own process, with
// the browser the contract stage reads designs with, and commits its receipt right after.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BoundedCommandAdapter } from '../../../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { buildSheetCheck } from '../../../src/commands/development-tooling/build-command/buildSheetCheck';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { syntheticPng } from '../../support/syntheticPng';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const root = process.argv[3];
const plan = buildPlanFixture();
const tested = join(root, '.cache/harness/part-tester', plan.name, 'run-test');

/** A git child started right after the sheet's browser closed, as the receipt commit is. */
function child() {
	const run = new BoundedCommandAdapter().run('git', ['--version'], { timeoutMs: 20_000 });
	const lost = new Promise<string>((resolve) =>
		setTimeout(() => resolve('no exit reported'), 6000)
	);
	const said = run.then(
		(result) => `exit ${result.code}`,
		(error: Error) => `failed: ${error.message}`
	);
	return Promise.race([said, lost]);
}

const size = (file: string) => {
	const bytes = readFileSync(file);
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
};

mkdirSync(join(root, plan.folder), { recursive: true });
writeFileSync(join(root, plan.folder, 'run.json'), JSON.stringify({ result: plan }));
writeFileSync(join(root, plan.folder, 'shared-1.png'), syntheticPng(31, 29));
writeFileSync(join(root, plan.folder, 'artboard-0.png'), syntheticPng(1440, 960));

// The MOCK build: no judge, so no tester folder was made and no part has a verdict.
const drawn = await taskBuildPorts(root, 'zv81my49pj').sheet!(
	receiptFixture(plan).taskBuild!,
	plan
);
const mock = { sheet: relative(root, drawn), ...size(drawn), child: await child() };

// A build that ran one part: the Pill failed its look and left its pictures.
const failure = { row: 'e7', check: 'look', expected: 'a light fill', seen: 'a dark fill' };
const shot = join(tested, 'shared-1.example-31x29.png');
const built = join(tested, 'shared-1.built-31x29.png');
const proof = { picture: { built }, screenshots: [shot, built] };
const report = { part: 'Pill', verdict: 'fail', failures: [failure], ...proof };
writeFileSync(join(tested, 'shared-1.json'), JSON.stringify(report));
writeFileSync(shot, syntheticPng(1440, 960));
writeFileSync(built, syntheticPng(31, 29));
const said: string[] = [];
const log = console.log;
console.log = (line: string) => void said.push(line);
const exit = await buildSheetCheck(
	['--plan', plan.folder, '--tested', tested, '--out', 'again.png', '--only-tested'],
	root
);
console.log = log;
const again = size(join(root, 'again.png'));
const script = {
	...{ exit, said: relative(root, said.at(-1) ?? ''), width: again.width },
	...{ shorter: again.height < mock.height, fitted: again.height < 400, child: await child() }
};

console.log(JSON.stringify({ mock: { ...mock, height: undefined }, script }));
process.exit(0);

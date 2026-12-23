// @harness-uid u_5ph7c7a4hi
// Run under the shared heavy gate. Keep one subscription request or browser open at a time.
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { names } from './DesignFactory.hubCatalog';
import { outputFor } from './DesignFactory.layout';
const actions = {
	design: (name: string) => ['design', 'compose', name, '--migrate'],
	plan: (name: string) => ['plan', 'compose', name],
	build: (name: string) => ['build', 'compose', name],
	test: (name: string) => ['test', name]
};
const [mode, ...subset] = process.argv.slice(2);
const stages = Object.keys(actions) as (keyof typeof actions)[];
if (!['all', 'finish', ...stages].includes(mode))
	throw Error('Choose all, finish, design, plan, build or test');
const out = outputFor('Plans');
mkdirSync(out, { recursive: true });
for (const name of subset.length ? subset : names) {
	if (!names.includes(name)) throw Error('Use a Hub name');
	for (const stage of stages) {
		if (mode === 'finish' ? stage === 'design' : mode !== 'all' && mode !== stage) continue;
		const started = performance.now();
		const run = spawnSync('bun', ['src/cli/index.ts', ...actions[stage](name)], {
			encoding: 'utf8'
		});
		const ms = Math.round(performance.now() - started);
		const log = out + '/' + name + '-' + stage + '.log';
		writeFileSync(log, run.stdout + run.stderr, { mode: 0o600 });
		const timing = {
			name,
			stage,
			ms,
			status: run.status,
			at: new Date().toISOString(),
			...(stage === 'design' && run.status === 0 ? { modelMs: JSON.parse(run.stdout).modelMs } : {})
		};
		console.log(timing);
		appendFileSync(out + '/hub-timings.jsonl', JSON.stringify(timing) + '\n');
		if (run.status !== 0) throw Error('Check ' + log);
	}
}

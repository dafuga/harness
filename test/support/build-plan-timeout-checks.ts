import { readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import { runHarness } from './cli';

/** How long the fixture lets a model call run once it has started, and how long a stalled pretend call sleeps: well past that. */
const limitMs = 2000;
const stallMs = 8000;
/** Written beside the pretend model: it stalls the first calls of the named plan steps, as many as counted. */
const stall = `import{readFile,writeFile}from'node:fs/promises';
const file=import.meta.dir+'/stalls.json';
export default async prompt=>{
 const left=JSON.parse(await readFile(file,'utf8')),step=Object.keys(left).find(key=>prompt.startsWith(key));
 if(!step||left[step]<1)return;
 left[step]--;await writeFile(file,JSON.stringify(left));
 await Bun.sleep(${stallMs});
};`;
const late = ' gave no answer within 2 s of starting';
/**
 * A model call that gives no answer within its limit is stopped and tried once more. When the second
 * try gives none either, the plan ends with one line naming the stage and the limit, and its run
 * folder stays with what the earlier steps wrote.
 */
export async function checkCallTimeout(root: string, env: Record<string, string>) {
	const bin = join(root, 'fixture-bin');
	const dir = join(root, 'output/build-plans/ExamplePage');
	const previous = await readdir(dir).catch(() => [] as string[]);
	await writeFile(join(bin, 'stall.js'), stall);
	// The first step stalls once and passes when tried again; the second stalls both times.
	await writeFile(join(bin, 'stalls.json'), JSON.stringify({ 'Step 1.': 1, 'Step 2.': 2 }));
	const limits = { ...env, HARNESS_PLAN_CALL_MS: String(limitMs) };
	const result = await runHarness(['plan', 'page', 'ExamplePage'], root, false, limits);
	await Promise.all(['stall.js', 'stalls.json'].map((name) => rm(join(bin, name))));
	const lines = result.stderr.trim().split('\n');
	expect.soft(result.exitCode).toBe(1);
	expect.soft(result.stdout).toBe('');
	expect.soft(lines).toContain('Plan model: data' + late + '; trying it once more.');
	expect.soft(lines).toContain('Plan model: main' + late + '; trying it once more.');
	const [failed] = (await readdir(dir)).filter((name) => !previous.includes(name));
	const kept = 'The plan stopped; its partial run folder is kept: ';
	const ending = new RegExp(
		'^Error: Plan model call main' + late + ', twice\\. ' + kept + '.*/ExamplePage/' + failed + '$'
	);
	expect.soft(lines.at(-1)).toMatch(ending);
	// One line says why: no stack trace and no raw abort reach the terminal.
	expect.soft(result.stderr).not.toMatch(/AbortError|^\s+at /m);
	const files = await readdir(join(dir, failed));
	// The step answered on its second try is kept; the plan itself was never written.
	expect.soft(files).toContain('step-data-1.json');
	expect.soft(files).not.toContain('step-main-1.json');
	expect.soft(files).not.toContain('run.json');
}

// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { partCheckMs } from '../part-tester/partCheckTime';
import { askedKind } from '../part-tester/partContainer';
import type { PartReport } from '../part-tester/partTester.types';
import type { JudgeAway, JudgeResult, PartFlags } from './judgeHost.types';
import { quoted } from './judgeLinks';
import { runOnJudgeHost } from './runOnJudgeHost';

/**
 * Inside the time a part task's check has (300 s, and 600 s for the page, whose review may run
 * longer), with 30 s of room to send the tree and fetch the result.
 */
const checkMs = (kind: unknown) =>
	partCheckMs(askedKind(String(kind ?? 'component')).kind) - 30_000;

/** Flags that name this computer's files or ran here already: the host gets its own. */
const local = new Set(['test', 'out', 'libs', 'props']);

/** Pure: the check as the judging host runs it, writing into the folder that comes back. */
export function partCommand(entry: string, flags: PartFlags, repo: string) {
	const words = Object.entries(flags).flatMap(([name, value]) => {
		if (local.has(name) || value === undefined) return [];
		const given = [value].flat().map(String);
		const kept = name === 'rows' ? given.map((path) => relative(repo, resolve(repo, path))) : given;
		return kept.flatMap((word) => [`--${name}`, quoted(word)]);
	});
	return [
		'mkdir -p "$run/result/out"',
		'if [ -d "$run/in/eye-review" ]; then cp -R "$run/in/eye-review" "$run/result/out/"; fi',
		'set +e',
		[
			...['bun', 'run', quoted(entry), ...words, '--out', '"$run/result/out"'],
			'${LD_LIBRARY_PATH:+--libs "$LD_LIBRARY_PATH"}',
			...(flags.props ? ['--props', '"$run/in/props.json"'] : []),
			'>"$run/result/said" 2>&1'
		].join(' '),
		'echo $? >"$run/result/exit"',
		'set -e'
	].join('\n');
}

/** What the host needs of this computer's files: the eye reviews it kept and props given by hand. */
async function partInputs(repo: string, out: string, flags: PartFlags) {
	const inputs = await mkdtemp(join(tmpdir(), 'judge-inputs-'));
	const cache = join(out, 'eye-review');
	if (existsSync(cache)) await cp(cache, join(inputs, 'eye-review'), { recursive: true });
	if (typeof flags.props === 'string')
		await cp(resolve(repo, flags.props), join(inputs, 'props.json'));
	return inputs;
}

/** Keep what the host left where a check here leaves it, with every path as this computer names it. */
async function keep(result: JudgeResult, repo: string, out: string, stem: string) {
	const here = (text: string) =>
		text.replaceAll(join(result.remoteResult, 'out'), out).replaceAll(result.remoteTree, repo);
	const came = join(result.folder, 'out');
	await cp(came, out, { recursive: true, force: true });
	const file = join(out, `${stem}.json`);
	const text = await readFile(join(came, `${stem}.json`), 'utf8').catch(() => undefined);
	const report = text === undefined ? undefined : (JSON.parse(here(text)) as PartReport);
	if (report) await writeFile(file, here(text!));
	const said = here(await readFile(join(result.folder, 'said'), 'utf8'));
	const exit = Number(await readFile(join(result.folder, 'exit'), 'utf8'));
	return { report, said, exit };
}

/**
 * Judge one part on the judging host: the worker's files as they are here, the same tester, rows
 * and hash there. The report, pictures and eye reviews come back where a check here leaves them,
 * and the report names the computer that captured them. Nothing is judged on this computer.
 */
export async function handOverPart(
	away: JudgeAway,
	repo: string,
	entry: string,
	flags: PartFlags
): Promise<number> {
	const out = resolve(repo, String(flags.out ?? '.cache/harness/part-tester/out'));
	const stem = String(flags.stem ?? basename(String(flags.target)).replace(/\.[^.]+$/, ''));
	await mkdir(out, { recursive: true });
	// A verdict left by an earlier round must not be read as this round's.
	await rm(join(out, `${stem}.json`), { force: true });
	const inputs = await partInputs(repo, out, flags);
	const timeoutMs = checkMs(flags.kind);
	const job = { inputs, command: partCommand(entry, flags, repo), timeoutMs };
	const result = await runOnJudgeHost(away, repo, job).finally(() =>
		rm(inputs, { recursive: true, force: true })
	);
	try {
		const { report, said, exit } = await keep(result, repo, out, stem);
		console.log(`Judged on ${away.host}, handed over from ${away.from}.`);
		console.log(said.trimEnd());
		if (report && report.captured?.computer !== away.host) {
			await rm(join(out, `${stem}.json`), { force: true });
			console.log(`PART TESTER FAIL: the report was not captured on ${away.host}.`);
			return 1;
		}
		return report ? exit : exit || 1;
	} finally {
		await result.remove();
	}
}

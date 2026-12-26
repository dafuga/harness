import { execFile as nodeExecFile } from 'node:child_process';
import { chmod, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const execAsync = promisify(nodeExecFile);

export const geminiQuotaScreen = `Antigravity CLI 1.5.20
user@example.invalid (Google AI Ultra)
└ Models & Quota
Account: user@example.invalid
GEMINI MODELS
Models within this group: Gemini 4 Neon, Gemini 4 Carbon
  Weekly Limit Remaining
    [██████████████] 99.99%
    Refreshes in 6d 23h 58m
  Five Hour Limit Remaining
    [██████████████] 99.98%
    Refreshes in 4h 58m
CLAUDE AND GPT MODELS
Models within this group: Claude Opus 5.5, Claude Sonnet 5.5
Weekly Limit Remaining
[██████████████] 100.00%
Quota available
Five Hour Limit Remaining
[██████████████] 100.00%
Quota available`;

export async function listQuotaTmuxPids(): Promise<number[]> {
	const { stdout } = await execAsync('ps', ['-eo', 'pid=,args=']);
	return stdout
		.split('\n')
		.map((line) => line.trim())
		.filter((line) => /tmux\b.*harness-gemini-quota-/.test(line))
		.map((line) => Number(line.split(/\s+/, 1)[0]))
		.filter((pid) => Number.isInteger(pid) && pid > 0);
}

export async function createFakeAgyHome() {
	const home = await mkdtemp(join(await realpath(tmpdir()), 'gemini-quota-test-home-'));
	const pidFile = join(home, 'agy.pid');
	await mkdir(join(home, '.local', 'bin'), { recursive: true });
	const agyPath = join(home, '.local', 'bin', 'agy');
	const script = `#!/bin/sh
[ "$1" = "models" ] && exit 0
trap '' HUP
echo $$ > ${JSON.stringify(pidFile)}
printf 'Antigravity CLI 1.5.20\\nuser@example.invalid (Google AI Ultra)\\n? for shortcuts\\n'
while IFS= read -r line; do
  case "$line" in *"/usage"*) cat <<'EOF'
${geminiQuotaScreen}
EOF
  ;; esac
done
while true; do sleep 1; done
`;
	await writeFile(agyPath, script, 'utf8');
	await chmod(agyPath, 0o755);
	return { home, pidFile };
}

export async function spawnOrphanTmux(realTmuxBin: string) {
	const dir = await mkdtemp(join(await realpath(tmpdir()), 'harness-gemini-quota-'));
	const args = ['-f', '/dev/null', '-S', join(dir, 'tmux'), 'new-session', '-d', '-P', '-F'];
	const cmd = ['#{pid} #{pane_pid}', '-s', 'quota', 'sh', '-c', "trap '' HUP; sleep 60"];
	const { stdout } = await execAsync(realTmuxBin, [...args, ...cmd]);
	await rm(dir, { recursive: true, force: true });
	return stdout.trim().split(/\s+/).map(Number) as [number, number];
}

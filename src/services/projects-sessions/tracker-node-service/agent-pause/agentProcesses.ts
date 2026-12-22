// @harness-uid u_gvqtr5mdwv
import { basename } from 'node:path';
import type { AgentProcess } from './agentPause.types';

const shell = /^-?(?:sh|bash|zsh|dash|fish|ksh)$/;
const launcher = /^(?:env|nice)$/;
const gitPush = /\bgit\b(?:\s+-{1,2}[^\s;|&]+(?:\s+[^-\s;|&][^\s;|&]*)?)*\s+push\b/;
const merge = /\bgh\s+pr\s+merge\b|\bgh\s+api\b[^;|&]*\/merge\b|\b(?:harness|tracker)\s+land\b/;
const deploy = /\bdeploy\b/;

const program = ({ args }: AgentProcess) => basename(args.trim().split(/\s+/)[0] ?? '');

function below(rows: readonly AgentProcess[], roots: readonly AgentProcess[]): AgentProcess[] {
	const found = new Map(roots.map((row) => [row.pid, row]));
	for (let size = -1; size !== found.size; ) {
		size = found.size;
		for (const row of rows) if (found.has(row.ppid)) found.set(row.pid, row);
	}
	const top = new Set(roots.map(({ pid }) => pid));
	return [...found.values()].filter(({ pid }) => !top.has(pid));
}

/**
 * What runs below the agent of one pane. The agent is the process there, other than a shell,
 * started with this attempt's own `marker`; without it nothing is known.
 * Codex runs a command straight below itself, without a terminal, and keeps its own helpers on one.
 */
export function agentProcesses(
	rows: readonly AgentProcess[],
	panePid: number,
	{ cli, marker }: { cli: 'claude' | 'codex'; marker: string }
): { commands: boolean; shipping: boolean } | undefined {
	const pane = rows.filter(({ pid }) => pid === panePid);
	const agents = [...pane, ...below(rows, pane)].filter(
		(row) => row.args.includes(marker) && !shell.test(program(row)) && !launcher.test(program(row))
	);
	if (!agents.length) return undefined;
	// A wrapper and its binary both carry the marker. Neither is work below the agent.
	const own = new Set(agents.map(({ pid }) => pid));
	const work = below(rows, agents).filter(({ pid }) => !own.has(pid));
	return {
		commands: work.some(
			(row) =>
				shell.test(program(row)) || (cli === 'codex' && own.has(row.ppid) && /^\?+$/.test(row.tty))
		),
		shipping: work.some(({ args }) => gitPush.test(args) || merge.test(args) || deploy.test(args))
	};
}

// @harness-uid u_utmorzeusn
import { readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type {
	CosObservation,
	CosSupervisorOptions
} from '../../../services/projects-sessions/TrackerCosSupervisorService.types';
import { missingTmuxSession } from '../tracker-tmux-adapter/trackerTmuxClose';
import { cosHostCommand } from './cosHostCommand';
import type { CosProcess, CosRegistryEntry } from './observeCosSession.types';

const conversationId = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** The tmux arguments for the configured server. */
export function cosTmux(options: CosSupervisorOptions, ...args: string[]): string[] {
	const { tmux, socket } = options;
	return [tmux, ...(socket ? ['-L', socket] : []), ...args];
}

/**
 * Whether the Chief of Staff is running. Any sign of life counts, because a wrong "gone" would
 * close a working session or start a second one.
 */
export async function observeCosSession(
	options: CosSupervisorOptions,
	signal: AbortSignal
): Promise<CosObservation> {
	const panes = await panePids(options, signal);
	const processes = await processTable(options, signal);
	const inside = descendants(processes, panes);
	const agents = processes.filter(({ command }) => isCodingAgent(command));
	const running = agents.filter(({ pid }) => inside.has(pid));
	const registry = claudeRegistry(options);
	const sessionId = running
		.map(({ pid }) => registry.get(pid)?.sessionId)
		.find((id) => id && conversationId.test(id));
	const elsewhere = agents
		.filter(({ pid }) => !inside.has(pid))
		.filter(
			(agent) => named(agent.command, options.name) || openedIn(registry.get(agent.pid), options)
		)
		.map(({ pid }) => pid);
	return { alive: running.length > 0, ...(sessionId && { sessionId }), elsewhere };
}

/** Claude keeps each conversation as one file under whichever project directory it chose. */
export function cosConversationSaved(options: CosSupervisorOptions, sessionId: string): boolean {
	const projects = join(options.home, '.claude', 'projects');
	return entries(projects).some((project) =>
		Boolean(
			statSync(join(projects, project, `${sessionId}.jsonl`), { throwIfNoEntry: false })?.size
		)
	);
}

async function panePids(options: CosSupervisorOptions, signal: AbortSignal): Promise<number[]> {
	const target = `=${options.session}`;
	const list = cosTmux(options, 'list-panes', '-s', '-t', `${target}:`, '-F', '#{pane_pid}');
	const { code, stdout, stderr } = await cosHostCommand(options, list, signal);
	if (code === 0) return stdout.split('\n').filter(Boolean).map(Number);
	const missing =
		missingTmuxSession(stderr, options.session) ||
		/^can't find (?:session|window): /.test(stderr.trim());
	if (missing) return [];
	// An unreadable tmux says nothing about the session, so nothing may be changed.
	throw new DOMException(
		`Could not inspect tmux: ${stderr.trim().slice(0, 200)}`,
		'OperationError'
	);
}

async function processTable(
	options: CosSupervisorOptions,
	signal: AbortSignal
): Promise<CosProcess[]> {
	const list = ['/bin/ps', '-axww', '-o', 'pid=,ppid=,command='];
	const { code, stdout } = await cosHostCommand(options, list, signal);
	if (code !== 0) throw new DOMException('Could not read the process table', 'OperationError');
	return stdout.split('\n').flatMap((line) => {
		const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
		return match ? [{ pid: Number(match[1]), parent: Number(match[2]), command: match[3] }] : [];
	});
}

function descendants(processes: CosProcess[], roots: number[]): Set<number> {
	const found = new Set(roots);
	let size = -1;
	while (found.size !== size) {
		size = found.size;
		for (const { pid, parent } of processes) if (found.has(parent)) found.add(pid);
	}
	return found;
}

/** Claude or Codex, started directly or through an interpreter. */
function isCodingAgent(command: string): boolean {
	return command
		.split(' ', 2)
		.some(
			(word) =>
				['claude', 'codex'].includes(basename(word)) ||
				/\/claude\/versions\/|@anthropic-ai\/claude-code/.test(word)
		);
}

function named(command: string, name: string): boolean {
	const flag = `--remote-control ${name}`;
	const at = command.indexOf(flag);
	return at >= 0 && /^(?: -|$| [A-Z])/.test(command.slice(at + flag.length));
}

function openedIn(entry: CosRegistryEntry | undefined, { directory }: CosSupervisorOptions) {
	return entry?.kind === 'interactive' && entry.cwd === realpathSync(directory);
}

/** Claude's own record of each running process. Only these three fields are read. */
function claudeRegistry({ home }: CosSupervisorOptions): Map<number, CosRegistryEntry> {
	const directory = join(home, '.claude', 'sessions');
	const found = new Map<number, CosRegistryEntry>();
	for (const name of entries(directory)) {
		const pid = /^(\d+)\.json$/.exec(name)?.[1];
		if (!pid) continue;
		try {
			const { sessionId, cwd, kind } = JSON.parse(readFileSync(join(directory, name), 'utf8'));
			found.set(Number(pid), { sessionId, cwd, kind });
		} catch {
			// A half-written entry is read again on the next check.
		}
	}
	return found;
}

function entries(directory: string): string[] {
	try {
		return readdirSync(directory);
	} catch {
		return [];
	}
}

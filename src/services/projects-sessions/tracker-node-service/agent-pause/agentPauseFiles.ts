// @harness-uid u_gvqtr5mdwv
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { trackerClaudeSessionId } from '../../../../utils/projects-sessions/trackerClaudeSessionId';
import { transcriptFiles } from '../../tracker-native-runtime-service/trackerTranscriptScan';
import type { AgentRun } from './agentPause.types';

const tailBytes = 2 * 1024 * 1024;
const headBytes = 512 * 1024;

/** Process ids of the live marks in one attempt directory. Unreadable marks throw. */
export function liveTrackerRunMarks(attempt: string, alive = processAlive): number[] {
	let names: string[];
	try {
		names = readdirSync(join(attempt, 'busy'));
	} catch (error) {
		if ((error as { code?: string }).code === 'ENOENT') return [];
		throw error;
	}
	return names.map((name) => Number.parseInt(name, 10)).filter((pid) => pid > 0 && alive(pid));
}

function processAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch (error) {
		return (error as { code?: string }).code !== 'ESRCH';
	}
}

export function readAttempt(stateDirectory: string, { token }: AgentRun) {
	try {
		const attempt = join(stateDirectory, token);
		const brief = readFileSync(join(attempt, 'brief.md'), 'utf8');
		return { marks: liveTrackerRunMarks(attempt), brief };
	} catch {
		return undefined;
	}
}

/** The one conversation record of this attempt, or undefined when it is missing or ambiguous. */
export async function findAgentTranscript(
	roots: readonly string[],
	run: AgentRun,
	cwd: string | undefined
): Promise<string | undefined> {
	const found = new Set<string>();
	for (const root of roots) {
		if (run.cli === 'claude') claudeFiles(root, run, found);
		else if (cwd) await codexFiles(root, { startedAt: run.startedAt, cwd }, found);
	}
	return found.size === 1 ? [...found][0] : undefined;
}

function claudeFiles(root: string, { token }: AgentRun, found: Set<string>) {
	const name = `${trackerClaudeSessionId(token)}.jsonl`;
	if (!existsSync(root)) return;
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		const path = join(root, entry.name, name);
		if (entry.isDirectory() && existsSync(path)) found.add(realpathSync(path));
	}
}

async function codexFiles(
	root: string,
	{ startedAt, cwd }: { startedAt: number; cwd: string },
	found: Set<string>
) {
	for await (const path of transcriptFiles(root, 0, startedAt)) {
		const head = (await slice(path, 0, headBytes))?.split('\n')[0];
		if (head && isOwnRollout(head, { startedAt, cwd })) found.add(realpathSync(path));
	}
}

function isOwnRollout(line: string, { startedAt, cwd }: { startedAt: number; cwd: string }) {
	try {
		const { type, payload } = JSON.parse(line);
		// A sub-agent writes its own record beside this one; only the session itself counts.
		return (
			type === 'session_meta' &&
			payload.cwd === cwd &&
			typeof payload.source === 'string' &&
			Date.parse(payload.timestamp) >= startedAt - 60_000
		);
	} catch {
		return false;
	}
}

/** The newest complete lines of a record. */
export async function tailLines(path: string): Promise<string[] | undefined> {
	const text = await slice(path, -tailBytes, tailBytes);
	if (text === undefined) return undefined;
	const lines = text.split('\n');
	return text.length < tailBytes ? lines : lines.slice(1);
}

async function slice(path: string, from: number, length: number) {
	const file = await open(path, 'r').catch(() => undefined);
	if (!file) return undefined;
	try {
		const { size } = await file.stat();
		const position = from < 0 ? Math.max(0, size + from) : from;
		const buffer = Buffer.alloc(Math.min(length, size - position));
		const { bytesRead } = await file.read(buffer, 0, buffer.length, position);
		return buffer.subarray(0, bytesRead).toString('utf8');
	} finally {
		await file.close();
	}
}

import type { ChildProcess } from 'node:child_process';
import type { BoundedCommandResult } from '../../../adapters/execution-runtimes/BoundedCommandAdapter.types';
import { execIdentity } from './factoryRunExit101';
import { modelError } from './factoryRunOutput';
import { limit, privateAnswer, storeStreams } from './factoryRunPrivateFile';

function pipeObserver() {
	const identity = execIdentity(true);
	const chunks = { stdout: [] as Buffer[], stderr: [] as Buffer[] };
	const ended = { stdout: false, stderr: false };
	let size = 0;
	let dropped = false;
	function onSpawn(child: ChildProcess) {
		identity.observe(child);
		for (const key of ['stdout', 'stderr'] as const) {
			const pipe = child[key];
			pipe?.once('end', () => {
				ended[key] = true;
			});
			pipe?.once('error', () => {
				dropped = true;
			});
			pipe?.on('data', (chunk: Buffer) => {
				const take = Math.min(limit - size, chunk.length);
				if (take) chunks[key].push(Buffer.from(chunk.subarray(0, take)));
				size += take;
				if (take !== chunk.length) dropped = true;
			});
		}
	}
	function capture() {
		return {
			stdout: Buffer.concat(chunks.stdout),
			stderr: Buffer.concat(chunks.stderr),
			eof: ended.stdout && ended.stderr && !dropped
		};
	}
	return { identity, onSpawn, capture };
}

function retain(
	project: string,
	observer: ReturnType<typeof pipeObserver>,
	result?: BoundedCommandResult
) {
	const { stdout, stderr, eof } = observer.capture();
	const proof =
		observer.identity.label() + ' pipeBytes=' + stderr.length + ' stdoutBytes=' + stdout.length;
	const exact =
		eof && !!result && stdout.equals(result.stdout) && stderr.toString('utf8') === result.stderr;
	try {
		const hashes = storeStreams(project, stdout, stderr);
		const state = exact ? 'exact' : 'possibly-truncated';
		return { exact, label: proof + ' capture=' + state + ' ' + hashes };
	} catch {
		return { exact: false, label: proof + ' capture=unavailable private diagnostic unavailable' };
	}
}

function createAnswer(project: string) {
	try {
		return privateAnswer(project);
	} catch {
		throw modelError('E_MODEL_EXEC', 'Private diagnostic setup unavailable.');
	}
}

function finalMessage(answer: ReturnType<typeof privateAnswer>) {
	try {
		return answer.read();
	} catch {
		throw modelError('E_MODEL_OUTPUT', 'Invalid or missing private final message.');
	}
}

/** JSONL is diagnostic evidence only. A successful direct exit and both pipe EOFs are required. */
export async function diagnosticAnswer(
	project: string,
	run: (
		observe: (child: ChildProcess) => void,
		extra: string[],
		failure: () => string
	) => Promise<BoundedCommandResult>,
	failed: (result: BoundedCommandResult, label: string, signalLabel?: string) => Error
) {
	const answer = createAnswer(project);
	const observer = pipeObserver();
	try {
		const args = ['--json', '--output-last-message', answer.path];
		const result = await run(
			observer.onSpawn,
			args,
			() => ' [' + retain(project, observer).label + ']'
		);
		const proof = retain(project, observer, result);
		if (result.code !== 0 || !observer.identity.exited(0) || !proof.exact)
			throw failed(result, proof.label, observer.identity.signalLabel());
		return finalMessage(answer);
	} finally {
		answer.close();
	}
}

import type { ChildProcess } from 'node:child_process';
import { limit, persist } from './factoryRunPrivateFile';

// The label describes this direct spawn only. Never copy spawnfile, argv or environment text.
export function execIdentity(backtrace: boolean) {
	let pid: number | undefined;
	let code: number | null | undefined;
	let signal: ChildProcess['signalCode'] | undefined;
	function observe(child: ChildProcess) {
		pid = child.pid;
		child.once('exit', (status, cause) => {
			code = status;
			signal = cause;
		});
	}
	function label() {
		const exit = code === null ? 'none' : (code ?? 'unknown');
		const cause = signal ?? (typeof code === 'number' ? 'none' : 'unknown');
		return `child=codex-exec pid=${pid ?? 'unknown'} exit=${exit} signal=${cause} backtrace=${backtrace ? 'enabled' : 'disabled'}`;
	}
	return {
		observe,
		label,
		exited: (status: number) => code === status && !signal,
		signalLabel(details = true) {
			if (!signal) return undefined;
			return details ? label() : 'signal=' + signal;
		}
	};
}

// A text-only result cannot establish byte equality with a pipe we did not observe.
function textFallback(stderr: string, observed: number) {
	if (observed || stderr.includes('\ufffd') || Buffer.byteLength(stderr) > limit) throw Error();
	return Buffer.from(stderr);
}

// Observe the adapter's pipe before its first chunk. Only EOF plus a verified file proves
// completeness. The adapter may drop a pipe still held open after the direct child exits.
export function exit101Diagnostic(project: string) {
	if (process.env.HARNESS_FACTORY_EXIT101_DIAGNOSTIC !== '1') return undefined;
	const backtrace = process.env.RUST_BACKTRACE === '1';
	const retainAll = backtrace && process.env.HARNESS_FACTORY_EXIT101_JSON === '1';
	const identity = execIdentity(backtrace);
	const chunks: Buffer[] = [];
	let length = 0;
	let ended = false;
	function onSpawn(child: ChildProcess) {
		identity.observe(child);
		child.stderr?.once('end', () => {
			ended = true;
		});
		child.stderr?.on('data', (chunk: Buffer) => {
			length += chunk.length;
			if (length <= limit) chunks.push(Buffer.from(chunk));
		});
	}
	function save(stderr: string) {
		const proof = identity.label() + ' pipeBytes=' + length;
		try {
			if (length > limit) throw Error();
			const bytes = Buffer.concat(chunks);
			const matches = bytes.toString('utf8') === stderr;
			const saved = persist(project, matches ? bytes : textFallback(stderr, length));
			const state = ended && matches ? 'exact' : 'possibly-truncated';
			return { length: saved.length, label: proof + ' capture=' + state + ' ' + saved.label };
		} catch {
			return {
				length: length || Buffer.byteLength(stderr),
				label: proof + ' capture=unavailable private diagnostic unavailable'
			};
		}
	}
	return { onSpawn, save, backtrace, retainAll, signalLabel: identity.signalLabel };
}

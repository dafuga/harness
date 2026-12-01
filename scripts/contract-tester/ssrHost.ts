import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import type { CheckedErrorShape } from './lockedEvidence';
import {
	SSR_RESPONSE_MARKER,
	type SsrWorkerRequest,
	type SsrWorkerResponse
} from './ssrRenderWorker';

export interface SsrRenderRequest {
	pkgDir: string;
	/** Component path relative to the package, starting with "/". */
	componentFile: string;
	props?: Record<string, unknown>;
	snippets?: Record<string, string>;
	throwsName?: string | null;
}

export type SsrOutcome =
	| { kind: 'ok'; body: string; head: string }
	| { kind: 'threw'; error: CheckedErrorShape }
	| { kind: 'timeout'; phase: 'load' | 'render'; ms: number }
	| { kind: 'crashed'; reason: string };

export interface SsrHost {
	/** Loads the component; the deadline also covers the package's dev server start. */
	load(req: SsrRenderRequest, timeoutMs: number): Promise<SsrOutcome>;
	render(req: SsrRenderRequest, timeoutMs: number): Promise<SsrOutcome>;
	close(): Promise<void>;
}

const WORKER = fileURLToPath(new URL('./ssrRenderWorker.ts', import.meta.url));

interface Pending {
	resolve: (outcome: SsrOutcome) => void;
	timer: ReturnType<typeof setTimeout>;
	proc: ChildProcessWithoutNullStreams;
}

function spawnWorker(
	repoRoot: string,
	onLine: (line: string) => void,
	onExit: (reason: string) => void
): ChildProcessWithoutNullStreams {
	const bin = process.versions.bun ? process.execPath : 'bun';
	const proc = spawn(bin, [WORKER, repoRoot], { stdio: ['pipe', 'pipe', 'pipe'] });
	createInterface({ input: proc.stdout }).on('line', onLine);
	proc.stderr.resume();
	proc.stdin.on('error', () => {});
	proc.on('exit', (code, signal) => onExit(`SSR worker exited (${signal ?? code}).`));
	return proc;
}

async function stopWorker(proc: ChildProcessWithoutNullStreams | null): Promise<void> {
	if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
	await new Promise<void>((done) => {
		const timer = setTimeout(() => proc.kill('SIGKILL'), 5_000);
		proc.once('exit', () => {
			clearTimeout(timer);
			done();
		});
		proc.stdin.end();
	});
}

function toOutcome(res: SsrWorkerResponse): SsrOutcome {
	return res.ok
		? { kind: 'ok', body: res.body ?? '', head: res.head ?? '' }
		: { kind: 'threw', error: res.error };
}

/** Runs every render in a child process that is killed (SIGKILL) when a deadline passes. */
export function createSsrHost(repoRoot: string): SsrHost {
	let child: ChildProcessWithoutNullStreams | null = null;
	const pending = new Map<number, Pending>();
	let nextId = 1;
	const settle = (id: number, outcome: SsrOutcome) => {
		const entry = pending.get(id);
		if (!entry) return;
		clearTimeout(entry.timer);
		pending.delete(id);
		entry.resolve(outcome);
	};
	const onLine = (line: string) => {
		if (!line.startsWith(SSR_RESPONSE_MARKER)) return;
		const res = JSON.parse(line.slice(SSR_RESPONSE_MARKER.length)) as SsrWorkerResponse;
		settle(res.id, toOutcome(res));
	};
	const start = (): ChildProcessWithoutNullStreams => {
		const proc = spawnWorker(repoRoot, onLine, (reason) => {
			if (child === proc) child = null;
			for (const [id, entry] of [...pending]) {
				if (entry.proc === proc) settle(id, { kind: 'crashed', reason });
			}
		});
		return proc;
	};
	const send = (op: 'load' | 'render', req: SsrRenderRequest, ms: number) =>
		new Promise<SsrOutcome>((done) => {
			const proc = (child ??= start());
			const id = nextId++;
			const timer = setTimeout(() => {
				settle(id, { kind: 'timeout', phase: op, ms });
				if (child === proc) child = null;
				proc.kill('SIGKILL');
			}, ms);
			pending.set(id, { resolve: done, timer, proc });
			const message: SsrWorkerRequest = { id, op, ...req };
			proc.stdin.write(`${JSON.stringify(message)}\n`);
		});
	return {
		load: (req, ms) => send('load', req, ms),
		render: (req, ms) => send('render', req, ms),
		async close() {
			const proc = child;
			child = null;
			await stopWorker(proc);
		}
	};
}

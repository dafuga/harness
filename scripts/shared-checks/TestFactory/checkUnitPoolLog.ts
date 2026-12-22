import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

export const poolLog = (root: string) => join(root, '.cache/harness/unit-pool.log');

/** Where a starting pool writes: a detached one outlives its caller, so it writes to a file. */
export function poolOutput(root: string, ephemeral: boolean) {
	if (ephemeral) return 'inherit' as const;
	mkdirSync(dirname(poolLog(root)), { recursive: true });
	return openSync(poolLog(root), 'w');
}

export function closePoolOutput(output: number | 'inherit') {
	if (output !== 'inherit') closeSync(output);
}

/** The pool's own last words, added to the reason it could not be used. */
export function withPoolOutput(root: string, error: unknown) {
	let tail = '';
	try {
		tail = readFileSync(poolLog(root), 'utf8').slice(-3000);
	} catch {
		// An ephemeral pool already printed to this process.
	}
	const reason = (error as Error).message;
	return Error(tail ? `${reason}\nPool output (${poolLog(root)}):\n${tail}` : reason);
}

/** A run with its own throwaway pool neither reuses, re-pins nor stops the shared one. */
export function activePoolFile() {
	const own = process.env.HARNESS_UNIT_POOL_EPHEMERAL === '1';
	const name = own ? 'active-own-pool.json' : 'active-warm-pool.json';
	return join(homedir(), '.local/state/harness/test-units', name);
}

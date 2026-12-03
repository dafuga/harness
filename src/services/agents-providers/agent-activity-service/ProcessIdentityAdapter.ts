// @harness-uid u_vb356v5djk
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';
import type { ProcessFacts } from '../../../utils/agents-providers/agentLiveness';

const args = (pid: number) => ['-o', 'lstart=', '-p', String(pid)];
const limits = { timeoutMs: 3000, maxBuffer: 128000, env: { LC_ALL: 'C' } };

function answered(result: { code: number; stdout: Buffer }): ProcessFacts {
	if (result.code !== 0) return { exists: result.code === 1 ? false : undefined, startedAt: null };
	const started = result.stdout.toString('utf8').trim();
	return { exists: started !== '', startedAt: started || null };
}

/**
 * Asks the system about one process: whether it exists and when it started, which together
 * tell a process from a later one that was given the same number. Where the system cannot be
 * asked, nothing is claimed either way.
 */
export class ProcessIdentityAdapter {
	find(pid: number): ProcessFacts {
		try {
			return answered(new BoundedCommandAdapter().runSync('ps', args(pid), limits));
		} catch (error) {
			// ps ends with 1 for a number no process has; any other failure answers nothing.
			const absent = (error as { status?: number | null }).status === 1;
			return { exists: absent ? false : undefined, startedAt: null };
		}
	}

	/**
	 * The same answer without holding the event loop. Work that has other commands running asks
	 * this way: under Bun (seen on 1.2.18) a command awaited synchronously inside an event-loop
	 * callback makes the runtime miss the exit or the output end of the others.
	 */
	async read(pid: number): Promise<ProcessFacts> {
		try {
			return answered(await new BoundedCommandAdapter().run('ps', args(pid), limits));
		} catch {
			return { exists: undefined, startedAt: null };
		}
	}
}

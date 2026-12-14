// @harness-uid u_xmdbosntlk
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { commandDeadlines } from './commandDeadlines';

// A numeric exit belongs to the direct child. Other writers can still own either pipe.
// Never forge a stream end or a child close when the grace expires.
export function commandDrain(
	child: ChildProcessWithoutNullStreams,
	killGroup: (child: ChildProcessWithoutNullStreams) => void,
	finish: (code: number | null) => void
) {
	let code: number | null | undefined;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let pending = 2;
	let closed = false;
	let stopped = false;
	let settled = false;

	function settle(force: boolean) {
		if (settled) return;
		settled = true;
		clearTimeout(timer);
		if (force) {
			child.stdout.destroy();
			child.stderr.destroy();
		}
		if (!stopped) killGroup(child);
		finish(code ?? null);
	}
	function check() {
		if (code === undefined) return;
		if (stopped || code === null) settle(true);
		else if (closed && pending === 0) settle(false);
	}
	function exited(status: number | null) {
		if (code === undefined) {
			code = status;
			timer = setTimeout(() => settle(true), commandDeadlines.orphanPipeMs);
		}
		check();
	}
	function ended() {
		pending--;
		check();
	}
	child.stdout.once('end', ended);
	child.stderr.once('end', ended);
	child.once('exit', exited);
	child.once('close', (status) => {
		closed = true;
		exited(status);
	});
	return function stopDrain() {
		if (stopped || settled) return;
		stopped = true;
		killGroup(child);
		check();
	};
}

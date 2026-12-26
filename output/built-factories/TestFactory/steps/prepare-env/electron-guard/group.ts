import type { Ffi } from './group.types';

/** macOS memory group (jetsam coalition) of a process. Runs under Bun only. */
export async function groupReader(): Promise<(pid: number) => string> {
	if (process.platform !== 'darwin' || !process.versions.bun) return (pid) => `pid:${pid}`;
	// Not a literal: src/lib reaches this file, and Node consumers of its types have no bun:ffi.
	const name: string = 'bun:ffi';
	const { dlopen, FFIType, ptr } = (await import(name)) as Ffi;
	const { symbols } = dlopen('/usr/lib/libproc.dylib', {
		proc_pidinfo: {
			args: [FFIType.i32, FFIType.i32, FFIType.u64, FFIType.ptr, FFIType.i32],
			returns: FFIType.i32
		}
	});
	return (pid) => {
		const info = new BigUint64Array(5);
		const read = symbols.proc_pidinfo(pid, 20, 0n, ptr(info), info.byteLength);
		return read === info.byteLength ? String(info[1]) : `pid:${pid}`;
	};
}

/** The part of Bun's FFI used here. The public API types are built without Bun's own. */
export interface Ffi {
	FFIType: Record<'i32' | 'u64' | 'ptr', number>;
	ptr(view: BigUint64Array): unknown;
	dlopen(
		library: string,
		symbols: Record<string, { args: number[]; returns: number }>
	): {
		symbols: {
			proc_pidinfo(
				pid: number,
				flavor: number,
				arg: bigint,
				buffer: unknown,
				size: number
			): number;
		};
	};
}

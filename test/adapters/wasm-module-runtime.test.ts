import { measureWorkload } from '../support/measureWorkload';
import { readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { WasmModuleRuntimeAdapter } from '../../src/adapters/WasmModuleRuntimeAdapter';
import { WasmRuntimeAdapter } from '../../src/adapters/execution-runtimes/wasm-runtime-adapter/WasmRuntimeAdapter';
import { kernelArtifacts } from '../../src/utils/kernelArtifacts';

const file = kernelArtifacts().wasm ?? '';
const request = { operation: 'version' };

// Skipped, not passed, where `build:kernel` has not made the kernel.
test.skipIf(!file)(
	'a precompiled module, its bytes and a loader all run the same unit as the file adapter',
	async () => {
		const bytes = new Uint8Array(await readFile(file));
		const expected = await new WasmRuntimeAdapter(file).invoke(request);
		expect(expected.ok).toBe(true);
		const precompiled = new WasmModuleRuntimeAdapter(new WebAssembly.Module(bytes));
		expect(precompiled.kind).toBe('wasm');
		expect(await precompiled.invoke(request)).toEqual(expected);
		expect(await new WasmModuleRuntimeAdapter(bytes).invoke(request)).toEqual(expected);
		const loaded = new WasmModuleRuntimeAdapter(() =>
			Promise.resolve(new WebAssembly.Module(bytes))
		);
		expect(await loaded.invoke(request)).toEqual(expected);
		expect(await loaded.memoryBytes()).toBeGreaterThan(0);
		await loaded.close();
	}
);

test('a module without the JSON ABI, or bytes that are not Wasm, are unavailable', async () => {
	await measureWorkload('adapter.wasm-module-runtime', 'wasm-loader-failures', async () => {
		const empty = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]);
		expect(
			await new WasmModuleRuntimeAdapter(new WebAssembly.Module(empty)).invoke(request)
		).toEqual({
			ok: false,
			error: {
				code: 'runtime-unavailable',
				message:
					'Wasm module does not export the Harness JSON ABI (memory, harness_alloc, harness_free, harness_invoke)'
			}
		});
		const garbage = await new WasmModuleRuntimeAdapter(new Uint8Array([1, 2, 3])).invoke(request);
		expect(garbage).toMatchObject({ ok: false, error: { code: 'runtime-unavailable' } });
		const refused = new WasmModuleRuntimeAdapter(() => Promise.reject(new Error('no module here')));
		expect(await refused.invoke(request)).toEqual({
			ok: false,
			error: { code: 'runtime-failed', message: 'no module here' }
		});
	});
});

test('an invocation trap reports pointer, input bytes, and linear memory size', async () => {
	const trapped = await new WasmModuleRuntimeAdapter(trappingModule()).invoke(request);
	expect(trapped).toEqual({
		ok: false,
		error: {
			code: 'runtime-failed',
			message: expect.stringMatching(
				/unreachable[\s\S]*harness_invoke\(pointer=8, inputBytes=23, memoryBytes=65536\)/i
			)
		}
	});
});

/** One page, an allocator returning 8, a no-op free, and an invoke ending in unreachable. */
function trappingModule(): Uint8Array<ArrayBuffer> {
	return Uint8Array.of(
		...Buffer.from('0061736d01000000', 'hex'), // module header
		...Buffer.from('01110360017f017f60027f7f0060027f7f017e', 'hex'), // ABI signatures
		...Buffer.from('0304030001020503010001', 'hex'), // functions and memory
		...Buffer.from('073a04066d656d6f727902000d6861726e6573735f616c6c6f630000', 'hex'), // exports
		...Buffer.from('0c6861726e6573735f6672656500010e6861726e6573735f696e766f6b650002', 'hex'),
		...Buffer.from('0a0d03040041080b02000b0300000b', 'hex') // function bodies
	);
}

test('the file adapter still reports an unreadable file as unavailable', async () => {
	const missing = new WasmRuntimeAdapter('/nonexistent/unit.wasm');
	expect(missing).toBeInstanceOf(WasmModuleRuntimeAdapter);
	expect(await missing.invoke(request)).toEqual({
		ok: false,
		error: {
			code: 'runtime-unavailable',
			message: 'Wasm module /nonexistent/unit.wasm cannot be read'
		}
	});
});

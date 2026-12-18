import { isUiPartTesterHost } from '../src/commands/development-tooling/factory-command/factoryRunUiPartHost';
import { withTempDir } from './support/temporary';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { renderWorker } from '../src/commands/development-tooling/factory-command/factoryRunUiBrowser';
import { BoundedCommandAdapter } from '../src/adapters/execution-runtimes/BoundedCommandAdapter';
import { syntheticPng } from './support/syntheticPng';
const params = [
	process.cwd(),
	new Map([['/', 'SYNTHETIC_MODULE_MARKER_5CNEFY']]),
	'part',
	{ fixture: false, entry: '' }
] as const;
const timeout = { error: 'UI part verification timed out at page-open', stage: 'page-open' };
const reply = (result: unknown) => ({
	code: 0,
	stdout: Buffer.from(JSON.stringify(result)),
	stderr: ''
});
test('a stuck page opens a fresh browser worker once and returns only checked images', async () => {
	const shots = [
		[1440, 900],
		[768, 1024],
		[390, 844]
	].map(([width, height]) => {
		const bytes = syntheticPng(width, height);
		return {
			width,
			height,
			bytes: bytes.toString('base64'),
			sha256: createHash('sha256').update(bytes).digest('hex')
		};
	});
	const run = vi
		.spyOn(BoundedCommandAdapter.prototype, 'run')
		.mockResolvedValueOnce(reply(timeout))
		.mockResolvedValueOnce(reply({ shots }));
	try {
		const out = await renderWorker(...params);
		expect(out).toHaveLength(3);
		run.mockResolvedValueOnce(reply({ shots: [shots[0], shots[2]] }));
		await expect(renderWorker(...params)).rejects.toThrow('Incomplete capture');
		expect(run).toHaveBeenCalledTimes(3);
		expect(run.mock.calls[0][2]?.timeoutMs).toBeGreaterThan(0);
		expect(run.mock.calls[0][1]?.join(' ')).not.toContain('SYNTHETIC_MODULE_MARKER_5CNEFY');
	} finally {
		run.mockRestore();
	}
});
test.each([
	[timeout, 2],
	[{ error: 'Invalid rendered part' }, 1],
	[{ shots: [] }, 1]
] as const)('bounds retries and rejects missing evidence %#', async (result, count) => {
	const run = vi.spyOn(BoundedCommandAdapter.prototype, 'run').mockResolvedValue(reply(result));
	try {
		await expect(renderWorker(...params)).rejects.toThrow();
		expect(run).toHaveBeenCalledTimes(count);
	} finally {
		run.mockRestore();
	}
});

test.runIf(isUiPartTesterHost())(
	'a driver handle that survives page-open failure cannot hang the receipt process',
	async () => {
		await withTempDir('ui-worker-', async (root) => {
			const dir = join(root, 'node_modules/playwright');
			mkdirSync(dir, { recursive: true });
			writeFileSync(
				join(dir, 'index.js'),
				`
 const close=async()=>{};
 const context={route:async()=>{},close,newPage:async()=>{
 setInterval(()=>{},1000);
 throw Object.assign(Error("private"),{name:"TimeoutError"});
 }};
 exports.chromium={launch:async()=>({newContext:async()=>context,close})};
 `
			);
			const worker = join(
				process.cwd(),
				'src/commands/development-tooling/factory-command/factoryRunUiRender.ts'
			);
			const result = await new BoundedCommandAdapter().run('bun', ['--no-install', worker], {
				timeoutMs: 8000,
				input: JSON.stringify({ root, part: 'title', modules: [], mounted: { fixture: false } })
			});
			expect(result.code).toBe(0);
			expect(JSON.parse(result.stdout.toString())).toEqual(timeout);
		});
	},
	12000
);

import { BoundedCommandAdapter } from '../../src/adapters/execution-runtimes/BoundedCommandAdapter';

const input = 'I'.repeat(9142);
const prefix = 'H'.repeat(338) + input + '\n';
const footer = '\nFAKE_PANIC_FOOTER\n';
const binary = [0, 255, 13, 10];

// Only the direct child reads stdin. The inherited writer has no new inputs and is self-limiting.
export function fakeCommand(writer: string, detached = false, code = 101) {
	return `
const fs = require('node:fs');
fs.writeSync(2, 'H'.repeat(338) + fs.readFileSync(0,'utf8') + '\\n');
const child = require('node:child_process').spawn(process.execPath,['-e',${JSON.stringify(writer)}],
	{detached:${detached},stdio:['ignore','inherit','inherit']});
child.unref();
process.exitCode = ${code};
`;
}

function delayedBytes(first: 'stdout' | 'stderr', ms: number) {
	const out = `fs.writeSync(1, Buffer.from([${binary.join(',')}]));`;
	const err = `fs.writeSync(2, ${JSON.stringify(footer)});`;
	const both = first === 'stdout' ? [out, err] : [err, out];
	return `const fs=require('node:fs');
	setTimeout(()=>{
		${both[0]}
		fs.closeSync(${first === 'stdout' ? 1 : 2});
		setTimeout(()=>{ ${both[1]} }, 40);
	},${ms});`;
}

export async function collectFixture(
	kind: 'direct' | 'group' | 'detached',
	first: 'stdout' | 'stderr',
	code = 101
) {
	const adapter = new BoundedCommandAdapter();
	const writer = delayedBytes(first, kind === 'detached' ? 2200 : 80);
	const script =
		kind === 'direct'
			? `require('node:fs').writeSync(2,${JSON.stringify(prefix)});process.exitCode=${code};` +
				writer
			: fakeCommand(writer, kind === 'detached', code);
	const events: string[] = [];
	const result = await adapter.run('node', ['-e', script], {
		timeoutMs: 6500,
		input,
		onSpawn(child) {
			child.once('exit', () => events.push('exit'));
			child.stdout!.once('end', () => events.push('stdout'));
			child.stderr!.once('end', () => events.push('stderr'));
			child.on('close', () => events.push('close'));
		}
	});
	return {
		code: result.code,
		stdout: result.stdout.equals(Buffer.from(binary)),
		stderr: result.stderr === prefix + footer,
		events
	};
}

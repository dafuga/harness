import { PassThrough } from 'node:stream';
import { expect, test } from 'vitest';
import { ProtectedBrowserAdapter } from '../../../src/adapters/execution-runtimes/ProtectedBrowserAdapter';

const name = 'harness-browser-google-slack';
const config = {
	profile: 'google-slack',
	image: 'harness-protected-chrome:test',
	socket: '/executor/docker.sock',
	dockerConfig: '/executor/docker',
	seccomp: '/repo/seccomp.json',
	broker: 'https://broker.test'
};
const approver = { id: 'phone-1', role: 'approver' as const, signingKey: 'public-point' };

/** An engine holding at most this one container. */
function engine(exitCode = 0) {
	const calls: string[][] = [];
	const streams: string[][] = [];
	let state: 'absent' | 'running' | 'stopped' = 'absent';
	return {
		calls,
		streams,
		docker: async (args: readonly string[]) => {
			calls.push([...args]);
			if (args[0] === 'run') state = 'running';
			if (args[0] === 'stop') state = 'stopped';
			if (args[0] === 'rm') state = 'absent';
			if (args[0] === 'ps') return state === 'absent' ? '' : 'abc123';
			if (args[0] === 'inspect') return `${state === 'running'} ${exitCode}`;
			return '';
		},
		stream: (args: readonly string[]) => {
			streams.push([...args]);
			return new PassThrough();
		}
	};
}

test('the protected browser is confined, pinned to the phone and never restarts itself', async () => {
	const host = engine();
	const browser = new ProtectedBrowserAdapter(config, host);
	await browser.start({ ...approver, decisionKey: 'decision-point' });
	const run = host.calls.find(([command]) => command === 'run')!;
	expect(run).toEqual(
		expect.arrayContaining([
			`--hostname=${name}`,
			'--read-only',
			'--cap-drop=ALL',
			'--tmpfs=/tmp:rw,nosuid,nodev,size=1g,mode=1777',
			`--mount=type=volume,source=${name}-profile,target=/profile`,
			'--env=PROFILE_DEVICE=phone-1',
			'--env=PROFILE_BROKER=https://broker.test',
			'--env=PROFILE_APPROVER=public-point',
			'--env=PROFILE_DECISION_KEY=decision-point'
		])
	);
	expect(run.at(-1)).toBe(config.image);
	expect(run.join(' ')).not.toMatch(/--restart|--publish|(^| )-p |--network|privileged|type=bind/u);
	expect(await browser.running()).toBe(true);
});

test('the phone reaches the unlock socket only through docker exec', () => {
	const host = engine();
	new ProtectedBrowserAdapter(config, host).connect().destroy();
	expect(host.streams.map((args) => args.join(' '))).toEqual([
		`exec -i ${name} socat -T8 STDIO UNIX-CONNECT:/tmp/protected/phone.sock`
	]);
});

test.each([
	[0, true],
	[1, false]
])(
	'a container that exits with %i reports saved as %s and keeps its volume',
	async (code, saved) => {
		const host = engine(code);
		const browser = new ProtectedBrowserAdapter(config, host);
		expect(await browser.stop()).toBe(false);
		expect(host.calls.map(([command]) => command)).toEqual(['ps']);
		await browser.start(approver);
		expect(await browser.stop()).toBe(saved);
		expect(await browser.running()).toBe(false);
		expect(host.calls.flat()).not.toContain('volume');
	}
);

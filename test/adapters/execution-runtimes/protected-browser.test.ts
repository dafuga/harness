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

test('the driver socket is reached only through docker exec, and the first browser is named', async () => {
	const host = engine();
	const browser = new ProtectedBrowserAdapter({ ...config, browser: 'light' }, host);
	browser.view().destroy();
	expect(host.streams.map((args) => args.join(' '))).toEqual([
		`exec -i ${name} socat STDIO UNIX-CONNECT:/tmp/protected/view.sock`
	]);
	await browser.start(approver);
	expect(host.calls.find(([command]) => command === 'run')).toContain(
		'--env=PROFILE_BROWSER=light'
	);
});

test.each([
	['light', 'full'],
	['full', 'light']
])('a page open in %s is reopened in %s inside the same container', async (first, second) => {
	const host = engine();
	const answers = [first, first, '', second];
	const docker = async (args: readonly string[]) =>
		args.includes('cat') ? (host.calls.push([...args]), answers.shift()!) : host.docker(args);
	const browser = new ProtectedBrowserAdapter(config, { ...host, docker });
	await browser.start(approver);
	host.calls.length = 0;
	expect(await browser.reopen(new AbortController().signal)).toBe(second);
	expect(host.calls).toContainEqual(['kill', '--signal=USR1', name]);
	expect(host.calls.flat()).not.toContain('run');
	expect(host.calls.flat()).not.toContain('stop');
});

test('a container that ends while it changes browser is a failure, and a cancelled one is not asked', async () => {
	const host = engine();
	const docker = async (args: readonly string[]) => {
		if (args[0] === 'kill') await host.docker(['stop']);
		return args.includes('cat') ? 'light' : host.docker(args);
	};
	const browser = new ProtectedBrowserAdapter(config, { ...host, docker });
	await browser.start(approver);
	await expect(browser.reopen(AbortSignal.abort())).rejects.toThrow();
	expect(await browser.running()).toBe(true);
	await expect(browser.reopen(new AbortController().signal)).rejects.toThrow('another way');
});

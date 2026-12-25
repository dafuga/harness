import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { ContainerBrowserHost } from '../../src/adapters/execution-runtimes/ContainerBrowserAdapter.types';
import { expect } from 'vitest';
import { pipeline } from 'node:stream/promises';

// Only a random, network-disabled fixture volume may be replaced. The backup
// sees the stopped profile read-only and carries just the sealed archive.
export async function restoreEmptyVolume(docker: ContainerBrowserHost['docker'], name: string) {
	expect(name).toMatch(/^harness-browser-chrome-test-[a-f0-9]{12}$/u);
	const volume = name + '-profile';
	const backup = name + '-backup';
	const copy = (source: string, target: string) =>
		docker([
			'run',
			'--rm',
			'--network=none',
			'--read-only',
			'--cap-drop=ALL',
			'--security-opt=no-new-privileges',
			'--pull=never',
			'-v',
			source + ':/source:ro',
			'-v',
			target + ':/profile',
			'--entrypoint',
			'/bin/sh',
			'harness-protected-chrome:test',
			'-ec',
			'test "$(ls -A /source)" = profile.enc && test ! -L /source/profile.enc && ' +
				'test -s /source/profile.enc && test -z "$(ls -A /profile)" && ' +
				'umask 077 && cp /source/profile.enc /profile/ && cmp /source/profile.enc /profile/profile.enc'
		]);
	try {
		await copy(volume, backup);
		await docker(['volume', 'rm', volume]);
		await copy(backup, volume);
	} finally {
		await docker(['volume', 'rm', backup]);
	}
}

// The caller owns both disposable engines. Only the sealed fixture crosses the pipe.
export async function pullFixture(
	volume: string,
	from: ContainerBrowserHost,
	to: ContainerBrowserHost
) {
	expect(volume).toMatch(/^harness-browser-chrome-test-[a-f0-9]{12}-profile$/u);
	const flags = [
		'run',
		'--rm',
		'--network=none',
		'--read-only',
		'--cap-drop=ALL',
		'--security-opt=no-new-privileges',
		'--pull=never',
		'--entrypoint',
		'sh'
	];
	const image = 'harness-protected-chrome:test';
	const read = [...flags, '-v', volume + ':/profile:ro', image, '-ec'];
	const archive = '/profile/profile.enc';
	const digest = (host: ContainerBrowserHost) =>
		host.docker([
			...read,
			'test "$(ls -A /profile)" = profile.enc && test ! -L ' +
				archive +
				' && test -s ' +
				archive +
				' && sha256sum ' +
				archive
		]);
	const before = await digest(from);
	expect(
		await to.docker(['volume', 'ls', '--format', '{{.Name}}', '--filter', 'name=^' + volume + '$'])
	).toBe('');
	const source = from.stream([...read, 'cat ' + archive]);
	const target = to.stream([
		...flags,
		'-i',
		'-v',
		volume + ':/profile',
		image,
		'-ec',
		'test -z "$(ls -A /profile)" && umask 077 && cat > /profile/profile.pending && test -s /profile/profile.pending && mv /profile/profile.pending /profile/profile.enc && echo stored'
	]);
	let result = '';
	await pipeline(source, target, async (output) => {
		for await (const chunk of output) result += chunk;
	});
	expect(result.trim()).toBe('stored');
	expect((await digest(to)) === before).toBe(true);
}

export async function chromeSessionFixture(
	docker: ContainerBrowserHost['docker'],
	name: string,
	phase: 'enroll' | 'restart' | 'read'
): Promise<string> {
	const fixture = resolve(import.meta.dirname, 'protectedChromeSession.py');
	// The image is read-only. Only the fixed synthetic test program goes in argv.
	const script = await readFile(fixture, 'utf8');
	return docker(['exec', name, 'python3', '-c', script, phase], 65_000);
}

export async function waitForChrome(
	inside: (...command: string[]) => Promise<string>
): Promise<string> {
	const readScreen =
		'lock=$(readlink /tmp/protected/home/google-chrome/SingletonLock) && ' +
		'test "$(cat "/proc/${lock##*-}/comm")" = chrome && ' +
		'xprop -root _NET_CLIENT_LIST | grep -q "window id # 0x" || exit 1';
	for (let attempt = 0; attempt < 40; attempt++) {
		const version = await inside(
			'bash',
			'-c',
			`${readScreen}; socat -T1 -u TCP:127.0.0.1:5900 STDOUT | head -c 12`
		).catch(() => '');
		if (version) return version;
		await new Promise((done) => setTimeout(done, 500));
	}
	// Tells a container that ended from a window that is missing. Names of programs only, no addresses.
	const look =
		'echo "open: $(cat /tmp/protected/open 2>&1)"; readlink /tmp/protected/home/google-chrome/SingletonLock; ' +
		'timeout 2 xprop -root _NET_CLIENT_LIST _NET_SUPPORTING_WM_CHECK 2>&1; ' +
		// Every window the display itself knows, without its title: a window can exist and not be listed.
		'for id in $(timeout 2 xwininfo -root -children | grep -oE "^ +0x[0-9a-f]+"); do echo "$id" ' +
		'$(timeout 2 xwininfo -id "$id" | grep -E "Width|Height|Map State|Override") ' +
		'$(timeout 2 xprop -id "$id" WM_CLASS WM_STATE | tr "\\n" " "); done; ps -eo pid,ppid,stat,etimes,comm';
	const state = await inside('bash', '-c', look).catch(String);
	throw new Error(`Stock Chrome did not start on the virtual display.\n${state}`);
}

export async function requireEmptyEngine(
	source: ContainerBrowserHost,
	target: ContainerBrowserHost,
	name: string
) {
	const info = ['info', '--format', '{{.ID}}'];
	expect(await source.docker(info)).not.toBe(await target.docker(info));
	for (const host of [source, target]) {
		expect(
			await host.docker([
				'volume',
				'ls',
				'--format',
				'{{.Name}}',
				'--filter',
				'name=^' + name + '-profile$'
			])
		).toBe('');
		expect(await host.docker(['ps', '-aq', '--filter', 'name=^/' + name + '$'])).toBe('');
	}
}

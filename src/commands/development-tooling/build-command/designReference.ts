import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';

type Input = Record<string, unknown>;
type Device = readonly [string, number, number];

function reject(message: string): never {
	throw Object.assign(new Error(message), { code: 'SELF_CHECK_NOT_CLEAN' });
}

function committed(root: string, ref: string) {
	try {
		return execFileSync(
			'git',
			ref.endsWith('^{commit}') ? ['rev-parse', '--verify', ref] : ['show', ref],
			{
				cwd: root,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'ignore'],
				maxBuffer: 4 * 1024 * 1024,
				timeout: 5000,
				env: { ...process.env, GIT_NO_LAZY_FETCH: '1' }
			}
		);
	} catch {
		return reject('Missing committed approved prototype at ' + ref);
	}
}

export function referencePath(root: string, input: Input) {
	const name = input['page-name'];
	const required =
		input.designReference !== undefined ||
		/\bapproved\s+(?:Opus|prototype)\b/i.test(String(input.goal));
	if (typeof name !== 'string' || !/^[\w-]+$/.test(name)) {
		if (required) reject('Invalid approved prototype name');
		return undefined;
	}
	const dir = 'designs/' + name + '/';
	const path = dir + 'manifest.json';
	if (!required && !existsSync(join(root, path))) return undefined;
	return { dir, path, name };
}

function reference(root: string, input: Input) {
	const location = referencePath(root, input);
	if (!location) return undefined;
	const { name, dir, path } = location;
	const revision = input.designReference ?? 'HEAD';
	if (typeof revision !== 'string' || !/^(?:HEAD|[0-9a-f]{40})$/.test(revision))
		reject('Invalid approved prototype revision');
	const commit = committed(root, revision + '^{commit}').split('\n')[0];
	const sha = commit.match(/^([\da-f]{40})$/)?.[1];
	if (!sha) reject('Cannot pin approved prototype revision');
	const manifest = JSON.parse(committed(root, sha + ':' + path));
	if (
		manifest.name !== name ||
		manifest.status !== 'approved' ||
		!Array.isArray(manifest.artboards)
	)
		reject('Expected approved prototype in ' + path);
	return ([device, width, height]: Device) => {
		const matches = manifest.artboards.filter((b: Input) => b.viewport === device);
		const board = matches[0];
		if (
			matches.length !== 1 ||
			board.width !== width ||
			board.height !== height ||
			typeof board.path !== 'string' ||
			!board.path.startsWith(dir) ||
			!/^[-\w.]+\.html$/.test(board.path.slice(dir.length))
		)
			reject(device + ' needs one approved prototype at ' + width + 'x' + height);
		return committed(root, sha + ':' + board.path);
	};
}

async function pixels(browser: Browser, html: string, [, width, height]: Device) {
	const page = await browser.newPage({
		viewport: { width, height },
		javaScriptEnabled: false,
		offline: true,
		serviceWorkers: 'block',
		reducedMotion: 'reduce'
	});
	try {
		await page.route('**/*', (route) => route.abort());
		await page.setContent(html, { timeout: 10000 });
		return await page.screenshot({ animations: 'disabled', fullPage: true, timeout: 10000 });
	} finally {
		await page.close();
	}
}

export async function checkReference(root: string, input: Input, devices: readonly Device[]) {
	const read = reference(root, input);
	if (!read) return;
	const boards = devices.map(read);
	const browser = await (await loadChromium(root)).launch();
	try {
		for (const [index, device] of devices.entries()) {
			const candidate = String(input[device[0] + '-html']);
			const expected = await pixels(browser, boards[index], device);
			const actual = await pixels(browser, candidate, device);
			if (!expected.equals(actual))
				reject(
					device[0] + ' differs from the approved prototype at ' + device[1] + 'x' + device[2]
				);
		}
	} finally {
		await browser.close();
	}
}

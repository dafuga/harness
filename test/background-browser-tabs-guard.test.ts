import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { openHiddenTarget } from '../scripts/needs-you-canary/cdpConnection';
import { withTempDir } from './support/temporary';

afterEach(() => {
	vi.unstubAllGlobals();
});

const checkedExtensions = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.sh']);
const jsonNewPattern = /\/json\/new\b/;
const createTargetPattern = /Target\.createTarget\s*['"]?\s*,\s*(\{[\s\S]*?\})/g;

async function collectFiles(dir: string): Promise<string[]> {
	let entries;
	try {
		entries = await readdir(dir, { withFileTypes: true });
	} catch {
		return [];
	}
	const files: string[] = [];
	for (const entry of entries) {
		const full = join(dir, entry.name);
		if (entry.isDirectory()) {
			files.push(...(await collectFiles(full)));
			continue;
		}
		const dot = entry.name.lastIndexOf('.');
		if (dot !== -1 && checkedExtensions.has(entry.name.slice(dot))) files.push(full);
	}
	return files;
}

function findVisibleTabViolations(relPath: string, source: string): string[] {
	if (!source.includes('/json/new') && !source.includes('Target.createTarget')) return [];
	const findings: string[] = [];
	if (jsonNewPattern.test(source)) {
		findings.push(`${relPath}: uses /json/new which opens a visible browser tab/window`);
	}
	for (const match of source.matchAll(createTargetPattern)) {
		const params = match[1] ?? '';
		if (!/\bhidden\s*:\s*true\b/.test(params)) {
			findings.push(`${relPath}: calls Target.createTarget without hidden: true`);
		}
		if (/\bnewWindow\s*:\s*true\b/.test(params) || /\bbackground\s*:\s*false\b/.test(params)) {
			findings.push(`${relPath}: calls Target.createTarget with visible window flags`);
		}
	}
	return findings;
}

async function scanDirectories(root: string, dirs: readonly string[]): Promise<string[]> {
	const files = (await Promise.all(dirs.map((dir) => collectFiles(join(root, dir))))).flat();
	const results = await Promise.all(
		files.map(async (file) =>
			findVisibleTabViolations(relative(root, file), await readFile(file, 'utf8'))
		)
	);
	return results.flat();
}

test('background scripts and src modules never open visible automation Chrome tabs', async () => {
	const violations = await scanDirectories(process.cwd(), ['scripts', 'src']);
	expect(violations).toEqual([]);
}, 15_000);

test('the guard rejects /json/new and visible Target.createTarget calls', async () => {
	await withTempDir('harness-visible-tab-guard-', async (root) => {
		await mkdir(join(root, 'scripts'), { recursive: true });
		await writeFile(
			join(root, 'scripts/safe.ts'),
			"await connection.send('Target.createTarget', { url: 'about:blank', hidden: true });\n"
		);
		expect(await scanDirectories(root, ['scripts'])).toEqual([]);

		await writeFile(
			join(root, 'scripts/bad-json-new.ts'),
			"await fetch('http://127.0.0.1:9333/json/new?about:blank', { method: 'PUT' });\n"
		);
		await writeFile(
			join(root, 'scripts/bad-target.ts'),
			"await send('Target.createTarget', { url: 'about:blank', background: true });\n"
		);
		await writeFile(
			join(root, 'scripts/bad-window.ts'),
			"await send('Target.createTarget', { url: 'about:blank', hidden: true, newWindow: true });\n"
		);

		const violations = await scanDirectories(root, ['scripts']);
		expect(violations).toEqual([
			'scripts/bad-json-new.ts: uses /json/new which opens a visible browser tab/window',
			'scripts/bad-target.ts: calls Target.createTarget without hidden: true',
			'scripts/bad-window.ts: calls Target.createTarget with visible window flags'
		]);
	});
});

interface RecordedCommand {
	method: string;
	params: Record<string, unknown>;
	sessionId?: string;
}

function cdpReplyResult(method: string): Record<string, unknown> {
	if (method === 'Target.createTarget') return { targetId: 'target-1' };
	if (method === 'Target.attachToTarget') return { sessionId: 'session-1' };
	return {};
}

function createFakeWebSocket(commands: RecordedCommand[]) {
	return class FakeWebSocket extends EventTarget {
		constructor(_url: string) {
			super();
			setTimeout(() => this.dispatchEvent(new Event('open')), 0);
		}
		send(raw: string) {
			const msg = JSON.parse(raw) as RecordedCommand & { id: number };
			commands.push({ method: msg.method, params: msg.params, sessionId: msg.sessionId });
			const data = JSON.stringify({ id: msg.id, result: cdpReplyResult(msg.method) });
			setTimeout(() => this.dispatchEvent(new MessageEvent('message', { data })), 0);
		}
		close() {}
	};
}

test('openHiddenTarget uses /json/version and Target.createTarget with hidden: true', async () => {
	const fetched: string[] = [];
	const commands: RecordedCommand[] = [];
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: string) => {
			fetched.push(input);
			return new Response(
				JSON.stringify({ webSocketDebuggerUrl: 'ws://127.0.0.1:9333/devtools/browser/1' })
			);
		})
	);
	vi.stubGlobal('WebSocket', createFakeWebSocket(commands));

	const target = await openHiddenTarget('http://127.0.0.1:9333');
	await target.send('Page.navigate', { url: 'https://dafuga-harness.pages.dev' });
	await target.close();

	expect(fetched).toEqual(['http://127.0.0.1:9333/json/version']);
	expect(commands).toEqual([
		{
			method: 'Target.createTarget',
			params: { url: 'about:blank', hidden: true },
			sessionId: undefined
		},
		{
			method: 'Target.attachToTarget',
			params: { targetId: 'target-1', flatten: true },
			sessionId: undefined
		},
		{
			method: 'Emulation.setDeviceMetricsOverride',
			params: { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false },
			sessionId: 'session-1'
		},
		{
			method: 'Page.navigate',
			params: { url: 'https://dafuga-harness.pages.dev' },
			sessionId: 'session-1'
		},
		{ method: 'Target.closeTarget', params: { targetId: 'target-1' }, sessionId: undefined }
	]);
});

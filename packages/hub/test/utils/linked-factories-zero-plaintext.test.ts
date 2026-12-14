import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createHomeChatWriter } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeChatWriter';
import { createHomeReads } from '../../../desktop/src/lib/development-tooling/desktop-initialization/tracker-overview-publisher/createHomeReads';
import { chatInput } from '../../src/routes/api/hub-home/homePayload';
import type { BrowserComputerService } from '../../src/services/networking-security/BrowserComputerService';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserApi, Query } from '../../src/utils/browserApi';
import {
	findDesignBoundaryViolations,
	findPlaintextLeaks,
	findServerLinkedReachability
} from '../support/linkedFactoryGuard';
import { liveTracker } from '../support/liveTracker';

const LINKED_STEP_IMPORT =
	'../../../../../../output/built-factories/ReadOpenAsksLinked/steps/read-open-asks/read-open-asks';

test('guard 1: no *Linked factory is reachable from server/Relay; planted 1-hop, $lib alias, unresolvable alias, dynamic import and multi-line re-export are all caught', () => {
	const repoRoot = join(process.cwd(), '../..');
	expect(findServerLinkedReachability(repoRoot)).toEqual([]);

	const tmp = mkdtempSync(join(tmpdir(), 'linked-guard-server-'));
	try {
		const routeDir = join(tmp, 'packages/hub/src/routes/api/bad');
		const libDir = join(tmp, 'packages/hub/src/lib');
		mkdirSync(routeDir, { recursive: true });
		mkdirSync(libDir, { recursive: true });
		writeFileSync(join(tmp, 'packages/hub/svelte.config.js'), "export default { kit: { alias: { $reports: '../reports/src' } } };\n");

		// 1-hop relative, $lib alias, unresolvable alias, literal & non-literal dynamic import(), and multi-line export ... from
		writeFileSync(
			join(routeDir, '+server.ts'),
			[
				"import { fromAlias } from '$lib/badBridge';",
				"import { nope } from '$unknown/nope';",
				"const dynPath = './hidden';",
				"export const GET = async () => (await import('./dynBridge')).run(fromAlias, nope);",
				'export const POST = async () => import(dynPath);',
				'export {\n\treexported\n} from "./reexportBridge";'
			].join('\n')
		);
		writeFileSync(join(libDir, 'badBridge.ts'), `import { executeReadOpenAsksLinked } from '${LINKED_STEP_IMPORT}';\nexport const fromAlias = executeReadOpenAsksLinked;\n`);
		writeFileSync(join(routeDir, 'dynBridge.ts'), `import { executeReadOpenAsksLinked } from '${LINKED_STEP_IMPORT}';\nexport const run = executeReadOpenAsksLinked;\n`);
		writeFileSync(join(routeDir, 'reexportBridge.ts'), `export {\n\texecuteReadOpenAsksLinked as reexported\n} from '${LINKED_STEP_IMPORT}';\n`);

		const caught = findServerLinkedReachability(tmp);
		expect(caught.some((c) => c.includes('badBridge.ts'))).toBe(true);
		expect(caught.some((c) => c.includes('unresolved-alias $unknown/nope'))).toBe(true);
		expect(caught.some((c) => c.includes('dynBridge.ts'))).toBe(true);
		expect(caught.some((c) => c.includes('non-literal-dynamic-import import(dynPath)'))).toBe(true);
		expect(caught.some((c) => c.includes('reexportBridge.ts'))).toBe(true);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
});

test('guard 2: every *Linked design uses placement host:mac + zero-plaintext rule and planted bad design is caught', () => {
	const factoriesDir = join(process.cwd(), '../../designs/factories');
	expect(findDesignBoundaryViolations(factoriesDir)).toEqual([]);

	const tmp = mkdtempSync(join(tmpdir(), 'linked-guard-design-'));
	try {
		mkdirSync(join(tmp, 'BadLinked'), { recursive: true });
		writeFileSync(
			join(tmp, 'BadLinked/factory.json'),
			JSON.stringify({ name: 'BadLinked', summary: 'Runs on web server', steps: [{ id: 'bad', placement: 'server' }] })
		);
		const caught = findDesignBoundaryViolations(tmp);
		expect(caught).toEqual(
			expect.arrayContaining([
				expect.stringContaining('placement must be "host:mac"'),
				expect.stringContaining('missing zero-plaintext server rule'),
				expect.stringContaining('missing full hidden-item guard rule')
			])
		);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
});

test('guard 3: LinkedReadsService reads and answers over the Mac link with zero plaintext in BrowserApi calls', async () => {
	const secretQuestion = 'SECRET_QUESTION_SHOULD_NEVER_HIT_WEB_SERVER';
	const secretTitle = 'SECRET_TITLE_SHOULD_NEVER_HIT_WEB_SERVER';
	const secretAnswer = 'SECRET_ANSWER_SHOULD_NEVER_HIT_WEB_SERVER';
	const secrets = [secretQuestion, secretTitle, secretAnswer];

	const tracker = liveTracker();
	try {
		tracker.store.appendLocal({
			itemId: 'asked1',
			fields: { title: secretTitle, agent: 'Synthetic agent', status: 'open' }
		});
		const flag = await tracker.post('/items/asked1/flag', {
			question: secretQuestion,
			options: [
				{ label: secretAnswer, effect: 'Proceed.', recommended: true },
				{ label: 'Wait', effect: 'Hold.' }
			]
		});
		expect(flag.status).toBe(200);

		const reads = createHomeReads(tracker.fetcher);
		const write = createHomeChatWriter(tracker.fetcher);
		const wire = <T>(value: T): T => JSON.parse(JSON.stringify(value));
		const linkRequests: Array<{ host: string; method: string; input: Record<string, unknown> }> = [];
		const linkChats: Array<Record<string, unknown>> = [];
		const hostId = 'a'.repeat(64);
		const link = {
			request: async (host: string, method: keyof typeof reads, input: Record<string, unknown>) => {
				linkRequests.push({ host, method, input: wire(input) });
				return wire(await reads[method](wire(input)));
			},
			chat: async (message: Record<string, unknown>) => {
				linkChats.push(wire(message));
				return wire(await write(wire(message), 'web'));
			},
			close: () => undefined
		} as unknown as BrowserComputerService;

		const httpCalls: string[] = [];
		const record = (call: { method: string; url: string; query?: Query; headers?: Record<string, string>; body?: unknown }) => {
			httpCalls.push(JSON.stringify(call));
		};
		const api: BrowserApi = {
			get: async <T>(path: string, query?: Query) => {
				record({ method: 'GET', url: path, query, headers: {} });
				if (path === '/api/remote/hosts') return { computers: [{ hostId, name: 'Mac', online: true }] } as T;
				return {} as T;
			},
			send: async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown) => {
				record({ method, url: path, headers: {}, body });
				return {} as T;
			},
			media: async (path: string, query?: Query) => {
				record({ method: 'GET', url: path, query, headers: {} });
				throw new Error('unexpected media call');
			},
			bytes: async (path: string, query?: Query) => {
				record({ method: 'GET', url: path, query, headers: {} });
				return new Uint8Array();
			}
		};

		const service = new LinkedReadsService(api, 'actor', () => link);
		try {
			const shown = await service.openAsks();
			// (a) The Mac link actually received the request and read from Tracker.
			expect(linkRequests).toEqual([{ host: hostId, method: 'homeOpenAsks', input: { version: 1 } }]);
			expect(tracker.asked).toContain('/items?flagged=1&limit=-1');
			// (b) The browser received the decrypted question, title, and answer option.
			if (shown.state !== 'ready') throw new Error(`expected ready, got ${shown.state}`);
			expect(shown.value.asks).toHaveLength(1);
			const [ask] = shown.value.asks;
			expect(ask.title).toBe(secretTitle);
			expect(ask.question).toBe(secretQuestion);
			expect(ask.options[0]?.label).toBe(secretAnswer);

			// Send the answer and verify it reached the Mac link and was stored in Tracker.
			const id = crypto.randomUUID();
			const message = chatInput.parse({
				id,
				agentId: ask.agentId,
				itemId: ask.itemId,
				question: ask.question,
				kind: 'answer',
				text: secretAnswer,
				option: 1
			});
			expect(await service.send(message)).toEqual({ id, status: 'sent' });
			expect(linkChats).toHaveLength(1);
			expect(linkChats[0]).toMatchObject({ id, itemId: 'asked1', text: secretAnswer, question: secretQuestion });
			expect(tracker.items.get('asked1')).toMatchObject({
				needs_daniel: false,
				answer: secretAnswer,
				answer_option: 1
			});

			// Only now assert that zero plaintext appeared in any BrowserApi call (URL, query, headers, body).
			expect(httpCalls.length).toBeGreaterThan(0);
			expect(findPlaintextLeaks(httpCalls, secrets)).toEqual([]);

			// Planted plaintext leak in URL, query, headers, or body is caught.
			const planted = [
				...httpCalls,
				JSON.stringify({
					method: 'POST',
					url: `/api/hub-home/${secretTitle}`,
					query: { q: secretQuestion },
					headers: { 'x-answer': secretAnswer },
					body: { question: secretQuestion }
				})
			];
			expect(findPlaintextLeaks(planted, secrets)).toEqual(secrets);
		} finally {
			service.close();
		}
	} finally {
		tracker.close();
	}
});

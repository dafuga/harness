import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserApi } from '../../src/utils/browserApi';
import {
	findDesignBoundaryViolations,
	findPlaintextLeaks,
	findServerLinkedReachability
} from '../support/linkedFactoryGuard';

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

		// 1-hop relative, $lib alias, unresolvable alias, dynamic import(), and multi-line export ... from
		writeFileSync(
			join(routeDir, '+server.ts'),
			[
				"import { fromAlias } from '$lib/badBridge';",
				"import { nope } from '$unknown/nope';",
				"export const GET = async () => (await import('./dynBridge')).run(fromAlias, nope);",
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
				expect.stringContaining('missing zero-plaintext server rule')
			])
		);
	} finally {
		rmSync(tmp, { recursive: true, force: true });
	}
});

test('guard 3: LinkedReadsService leaks zero plaintext to BrowserApi and planted plaintext request is caught', async () => {
	const httpPayloads: string[] = [];
	const api = {
		get: async (path: string, query?: Record<string, string>) => {
			httpPayloads.push(JSON.stringify({ method: 'GET', path, query }));
			if (path === '/api/remote/hosts') {
				return { computers: [{ hostId: 'a'.repeat(40), name: 'Mac', online: true, registeredAt: 1, devices: [] }] };
			}
			return {};
		},
		send: async (method: string, path: string, body?: unknown) => {
			httpPayloads.push(JSON.stringify({ method, path, body }));
			return {};
		}
	} as unknown as BrowserApi;

	const secretQuestion = 'SECRET_QUESTION_SHOULD_NEVER_HIT_WEB_SERVER';
	const secretTitle = 'SECRET_TITLE_SHOULD_NEVER_HIT_WEB_SERVER';
	const secretAnswer = 'SECRET_ANSWER_SHOULD_NEVER_HIT_WEB_SERVER';

	const service = new LinkedReadsService(api, 'owner-1', async () => ({
		request: async (method: string) =>
			method === 'homeOpenAsks'
				? {
						version: 1,
						status: 'ready',
						asks: [
							{
								itemId: 'item-1',
								agentId: 'agent-1',
								agentName: 'Agent',
								title: secretTitle,
								question: secretQuestion,
								options: [
									{ label: secretAnswer, effect: 'Proceed', recommended: true },
									{ label: 'Cancel', effect: 'Stop' }
								],
								since: '2026-12-14T12:00:00.000Z'
							}
						],
						total: 1,
						readAt: '2026-12-14T12:00:00.000Z'
					}
				: { id: '00000000-0000-4000-8000-000000000001', status: 'sent', outcome: 'stored' },
		close: () => {}
	}));

	expect((await service.openAsks()).state).toBe('ready');
	await service.send({
		id: '00000000-0000-4000-8000-000000000001',
		agentId: 'agent-1',
		itemId: 'item-1',
		kind: 'answer',
		question: secretQuestion,
		option: 1,
		text: secretAnswer
	});
	service.close();

	expect(findPlaintextLeaks(httpPayloads, [secretQuestion, secretTitle, secretAnswer])).toEqual([]);
	const planted = [...httpPayloads, JSON.stringify({ method: 'POST', path: '/api/hub-home/chat', body: { question: secretQuestion } })];
	expect(findPlaintextLeaks(planted, [secretQuestion, secretTitle, secretAnswer])).toEqual([secretQuestion]);
});

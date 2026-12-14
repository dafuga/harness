import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserApi } from '../../src/utils/browserApi';

function walkFiles(dir: string, predicate: (path: string) => boolean): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		const stat = statSync(full);
		if (stat.isDirectory()) out.push(...walkFiles(full, predicate));
		else if (predicate(full)) out.push(full);
	}
	return out;
}

test('no *Linked factory step is imported or reachable from Hub server code (+server.ts, hooks) or Relay Worker', () => {
	const repoRoot = join(process.cwd(), '../..');
	const serverFiles = [
		...walkFiles(join(repoRoot, 'packages/hub/src/routes'), (p) => p.endsWith('+server.ts')),
		...walkFiles(join(repoRoot, 'packages/hub/src'), (p) => /hooks(\.server)?\.ts$/.test(p)),
		...walkFiles(join(repoRoot, 'packages/relay/src'), (p) => p.endsWith('.ts'))
	];
	const forbiddenImport = /built-factories\/[A-Za-z0-9]+Linked\b/;
	const offenders: string[] = [];
	for (const file of serverFiles) {
		const source = readFileSync(file, 'utf8');
		if (forbiddenImport.test(source)) offenders.push(file);
	}
	expect(offenders, 'Server or Relay code must never import a *Linked factory').toEqual([]);
});

test('every *Linked factory design declares the Mac+browser-only / zero-plaintext web server rule', () => {
	const factoriesDir = join(process.cwd(), '../../designs/factories');
	const linked = readdirSync(factoriesDir).filter((name) => name.endsWith('Linked'));
	expect(linked.length).toBeGreaterThanOrEqual(7);
	for (const name of linked) {
		const raw = readFileSync(join(factoriesDir, name, 'factory.json'), 'utf8');
		expect(raw, `${name} must declare Mac+browser-only boundary`).toMatch(/Mac/i);
		expect(raw, `${name} must forbid plaintext on web server / D1`).toMatch(/NEVER see plaintext/i);
	}
});

test('LinkedReadsService never sends plaintext question, title, or answer in any HTTP request to the web server', async () => {
	const httpPayloads: string[] = [];
	const api = {
		get: async (path: string, query?: Record<string, string>) => {
			httpPayloads.push(JSON.stringify({ method: 'GET', path, query }));
			if (path === '/api/remote/hosts') {
				return {
					computers: [
						{ hostId: 'a'.repeat(40), name: 'Mac', online: true, registeredAt: 1, devices: [] }
					]
				};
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
		request: async (method: string) => {
			if (method === 'homeOpenAsks') {
				return {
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
				};
			}
			return { id: '00000000-0000-4000-8000-000000000001', status: 'sent', outcome: 'stored' };
		},
		close: () => {}
	}));

	const asks = await service.openAsks();
	expect(asks.state).toBe('ready');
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

	const combinedHttp = httpPayloads.join('\n');
	expect(combinedHttp).not.toContain(secretQuestion);
	expect(combinedHttp).not.toContain(secretTitle);
	expect(combinedHttp).not.toContain(secretAnswer);
});

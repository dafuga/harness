import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { LinkedReadsService } from '../../src/services/networking-security/LinkedReadsService';
import type { BrowserApi } from '../../src/utils/browserApi';

const FORBIDDEN_LINKED_IMPORT = /built-factories\/[A-Za-z0-9]+Linked\b/;
const IMPORT_SPECIFIER = /(?:from|import)\s+['"]([^'"]+)['"]/g;

function walkFiles(dir: string, predicate: (path: string) => boolean): string[] {
	if (!existsSync(dir)) return [];
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		const stat = statSync(full);
		if (stat.isDirectory()) out.push(...walkFiles(full, predicate));
		else if (predicate(full)) out.push(full);
	}
	return out;
}

function resolveLocalModule(fromFile: string, specifier: string): string | null {
	if (!specifier.startsWith('.')) return null;
	const base = resolve(dirname(fromFile), specifier);
	for (const candidate of [base, `${base}.ts`, `${base}.js`, join(base, 'index.ts')]) {
		if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
	}
	return null;
}

/** Walks server entrypoints and their transitive local imports to catch any *Linked factory import. */
function findServerLinkedReachability(repoRoot: string): string[] {
	const entrypoints = [
		...walkFiles(join(repoRoot, 'packages/hub/src/routes'), (p) => p.endsWith('+server.ts')),
		...walkFiles(join(repoRoot, 'packages/hub/src'), (p) => /hooks(\.server)?\.ts$/.test(p)),
		...walkFiles(join(repoRoot, 'packages/relay/src'), (p) => p.endsWith('.ts'))
	];
	const offenders: string[] = [];
	const seen = new Set<string>();
	const visit = (file: string, chain: string[]) => {
		if (seen.has(file)) return;
		seen.add(file);
		const source = readFileSync(file, 'utf8');
		if (FORBIDDEN_LINKED_IMPORT.test(source)) offenders.push(chain.join(' -> '));
		for (const match of source.matchAll(IMPORT_SPECIFIER)) {
			const next = resolveLocalModule(file, match[1]);
			if (next) visit(next, [...chain, next]);
		}
	};
	for (const entry of entrypoints) visit(entry, [entry]);
	return offenders;
}

function findDesignBoundaryViolations(factoriesDir: string): string[] {
	const violations: string[] = [];
	const linked = readdirSync(factoriesDir).filter((name) => name.endsWith('Linked'));
	for (const name of linked) {
		const raw = readFileSync(join(factoriesDir, name, 'factory.json'), 'utf8');
		const parsed = JSON.parse(raw) as { steps?: Array<{ id?: string; placement?: string }> };
		for (const step of parsed.steps ?? []) {
			if (step.placement !== 'host:mac') {
				violations.push(`${name}.${step.id}: placement must be "host:mac", got "${step.placement}"`);
			}
		}
		if (!/NEVER see plaintext/i.test(raw)) violations.push(`${name}: missing zero-plaintext server rule`);
	}
	return violations;
}

function findPlaintextLeaks(httpPayloads: string[], secrets: string[]): string[] {
	const combined = httpPayloads.join('\n');
	return secrets.filter((secret) => combined.includes(secret));
}

test('guard 1: no *Linked factory is reachable from server code (+server.ts, hooks, Relay) and planted 1-hop import is caught', () => {
	const repoRoot = join(process.cwd(), '../..');
	expect(findServerLinkedReachability(repoRoot)).toEqual([]);

	const tmp = mkdtempSync(join(tmpdir(), 'linked-guard-server-'));
	try {
		const routeDir = join(tmp, 'packages/hub/src/routes/api/bad');
		mkdirSync(routeDir, { recursive: true });
		writeFileSync(join(routeDir, '+server.ts'), "import { run } from './bridge';\nexport const GET = run;\n");
		writeFileSync(
			join(routeDir, 'bridge.ts'),
			"import { executeReadOpenAsksLinked } from '../../../../../../output/built-factories/ReadOpenAsksLinked/steps/read-open-asks/read-open-asks';\nexport const run = executeReadOpenAsksLinked;\n"
		);
		const caught = findServerLinkedReachability(tmp);
		expect(caught.length).toBeGreaterThan(0);
		expect(caught[0]).toContain('+server.ts');
		expect(caught[0]).toContain('bridge.ts');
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
			JSON.stringify({
				name: 'BadLinked',
				summary: 'Runs on web server',
				steps: [{ id: 'bad', placement: 'server' }]
			})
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

	const plantedPayloads = [
		...httpPayloads,
		JSON.stringify({ method: 'POST', path: '/api/hub-home/chat', body: { question: secretQuestion } })
	];
	expect(findPlaintextLeaks(plantedPayloads, [secretQuestion, secretTitle, secretAnswer])).toEqual([
		secretQuestion
	]);
});

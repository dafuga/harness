import { expect, test } from 'vitest';
import {
	proofArtifactPath,
	readProofArtifact,
	readProofCatalog
} from '../../src/components/projects-sessions/hubProjectPartsClient';
import type {
	ExplorerProofCatalog,
	ProofArtifactQuery,
	ProofQuery
} from '../../src/components/projects-sessions/hubProjectPartsClient.types';
import type { BrowserApi } from '../../src/utils/browserApi';
import {
	actor,
	colleague,
	evidenceFixture,
	other,
	outsider,
	project
} from '../support/evidenceFixture';
import { page, png, sha256 } from '../support/evidenceRecords';

const origin = 'https://fixture.example';

function catalogUrl(projectId: string, query: ProofQuery): string {
	const params = new URLSearchParams({
		branch: query.branch,
		commit: query.commit,
		mode: query.mode,
		targetId: query.targetId
	});
	return `${origin}/api/projects/${projectId}/proof?${params.toString()}`;
}

function artifactUrl(projectId: string, query: ProofArtifactQuery): string {
	return `${origin}${proofArtifactPath(projectId, query)}`;
}

test('proof endpoints enforce authentication, project membership and cross-tenant isolation', async () => {
	const f = evidenceFixture();
	const query: ProofQuery = {
		branch: 'verified',
		commit: f.commits.changed,
		mode: 'current',
		targetId: page
	};
	const shot = png('changed');
	const artifactQuery: ProofArtifactQuery = {
		...query,
		state: 'default',
		buildId: 'fixture-build',
		viewport: 'desktop',
		sha256: sha256(shot)
	};

	f.signIn(null);
	expect((await f.controller.handle(new Request(catalogUrl(project.id, query)))).status).toBe(401);
	expect(
		(await f.controller.handle(new Request(artifactUrl(project.id, artifactQuery)))).status
	).toBe(401);

	f.signIn(outsider);
	expect((await f.controller.handle(new Request(catalogUrl(project.id, query)))).status).toBe(403);
	expect(
		(await f.controller.handle(new Request(artifactUrl(project.id, artifactQuery)))).status
	).toBe(403);

	f.signIn(colleague);
	expect((await f.controller.handle(new Request(catalogUrl(project.id, query)))).status).toBe(200);
	expect((await f.controller.handle(new Request(catalogUrl(other.id, query)))).status).toBe(403);

	f.signIn(actor);
	const otherCatalog = await f.controller.handle(new Request(catalogUrl(other.id, query)));
	expect(otherCatalog.status).toBe(200);
	expect(((await otherCatalog.json()) as ExplorerProofCatalog).proofs).toEqual([]);
	const leaked = await f.controller.handle(new Request(artifactUrl(other.id, artifactQuery)));
	expect(leaked.status).toBe(404);
});

test('member reads proof catalog and verified PNG bytes by part, state, build and viewport', async () => {
	const shot = png('changed-real');
	const expectedHash = sha256(shot);
	const f = evidenceFixture({ screens: shot });
	const query: ProofQuery = {
		branch: 'verified',
		commit: f.commits.changed,
		mode: 'current',
		targetId: page
	};

	const catalogRes = await f.controller.handle(new Request(catalogUrl(project.id, query)));
	expect(catalogRes.status).toBe(200);
	const catalog = (await catalogRes.json()) as ExplorerProofCatalog;
	expect(catalog).toMatchObject({
		schema: 1,
		projectId: project.id,
		commit: f.commits.changed,
		target: { id: page, kind: 'pages' },
		totals: { pages: 1, components: 0, proofs: 1, states: 1, viewports: 1, current: 1 }
	});
	const [entry] = catalog.proofs;
	expect(entry).toMatchObject({
		targetId: page,
		kind: 'pages',
		state: 'default',
		buildId: 'fixture-build',
		viewport: 'desktop',
		revision: f.commits.changed,
		sha256: expectedHash,
		mediaType: 'image/png',
		side: 'after',
		current: true
	});

	const artRes = await f.controller.handle(
		new Request(
			artifactUrl(project.id, {
				...query,
				state: entry.state,
				buildId: entry.buildId,
				viewport: entry.viewport,
				sha256: entry.sha256
			})
		)
	);
	expect(artRes.status).toBe(200);
	expect(artRes.headers.get('Content-Type')).toBe('image/png');
	expect(artRes.headers.get('Cache-Control')).toBe('no-store');
	expect(artRes.headers.get('Referrer-Policy')).toBe('no-referrer');
	expect(artRes.headers.get('X-Content-Type-Options')).toBe('nosniff');
	expect(artRes.headers.get('X-Content-Sha256')).toBe(expectedHash);
	expect(new Uint8Array(await artRes.arrayBuffer())).toEqual(shot);
});

test('commit mode returns before and after proofs bound to each side revision', async () => {
	const f = evidenceFixture();
	const query: ProofQuery = {
		branch: 'main',
		commit: f.commits.changed,
		mode: 'commit',
		targetId: page
	};
	const catalog = (await (
		await f.controller.handle(new Request(catalogUrl(project.id, query)))
	).json()) as ExplorerProofCatalog;
	const before = catalog.proofs.find((p) => p.side === 'before');
	const after = catalog.proofs.find((p) => p.side === 'after');
	expect(before?.revision).toBe(f.commits.root);
	expect(after?.revision).toBe(f.commits.changed);

	const beforeRes = await f.controller.handle(
		new Request(
			artifactUrl(project.id, {
				...query,
				state: before!.state,
				buildId: before!.buildId,
				viewport: before!.viewport,
				sha256: before!.sha256,
				side: 'before'
			})
		)
	);
	expect(beforeRes.status).toBe(200);
	expect(new Uint8Array(await beforeRes.arrayBuffer())).toEqual(png('root'));
});

test('typed client encodes proof catalog and artifact queries and never synthesizes on refusal', async () => {
	const calls: [string, unknown][] = [];
	const api = {
		get: async (path: string, query?: Record<string, string>) => {
			calls.push([path, query]);
			return { schema: 1 };
		},
		send: async () => ({}),
		media: async (path: string, query?: Record<string, string>) => {
			calls.push([path, query]);
			return { bytes: png('client'), mediaType: 'image/png' };
		},
		bytes: async () => new Uint8Array()
	} as unknown as BrowserApi;

	const base: ProofQuery = {
		branch: 'verified',
		commit: 'a'.repeat(40),
		mode: 'current',
		targetId: page
	};
	const art: ProofArtifactQuery = {
		...base,
		state: 'default',
		buildId: 'build-42',
		viewport: 'desktop',
		sha256: 'b'.repeat(64),
		side: 'after'
	};
	await readProofCatalog(api, project.id, base);
	await readProofArtifact(api, project.id, art);
	expect(calls).toEqual([
		[`/api/projects/${project.id}/proof`, base],
		[`/api/projects/${project.id}/proof/artifact`, art]
	]);
	expect(proofArtifactPath(project.id, art)).toContain('buildId=build-42');
	expect(proofArtifactPath(project.id, art)).toContain('side=after');

	const refused = {
		...api,
		get: async () => {
			throw Object.assign(new Error('refused'), { status: 403, code: 'forbidden' });
		}
	} as unknown as BrowserApi;
	await expect(readProofCatalog(refused, project.id, base)).rejects.toThrow('refused');
});

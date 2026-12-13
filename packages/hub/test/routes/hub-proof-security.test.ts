import { expect, test } from 'vitest';
import type { EntityEvidenceResult } from '../../../desktop/src/models/verification-evidence/DesktopEvidence.types';
import { proofArtifactPath } from '../../src/components/projects-sessions/hubProjectPartsClient';
import type {
	ProofArtifactQuery,
	ProofQuery
} from '../../src/components/projects-sessions/hubProjectPartsClient.types';
import {
	proofEntries,
	proofEntry,
	verifyProofArtifact
} from '../../src/routes/api/[...path]/hub-projection-service/hub-proof-service/hubProof';
import { actor, evidenceFixture, project, refusal } from '../support/evidenceFixture';
import { clock, page, png, sha256 } from '../support/evidenceRecords';

const origin = 'https://fixture.example';

function catalogUrl(query: Record<string, string>): string {
	return `${origin}/api/projects/${project.id}/proof?${new URLSearchParams(query).toString()}`;
}

function artifactUrl(query: ProofArtifactQuery): string {
	return `${origin}${proofArtifactPath(project.id, query)}`;
}

test('artifact read refuses wrong build, state, viewport, sha256, corrupt bytes and non-PNG bytes', async () => {
	const shot = png('integrity');
	const f = evidenceFixture({ screens: shot });
	const valid: ProofArtifactQuery = {
		branch: 'verified',
		commit: f.commits.changed,
		mode: 'current',
		targetId: page,
		state: 'default',
		buildId: 'fixture-build',
		viewport: 'desktop',
		sha256: sha256(shot)
	};

	const wrongBuild = await f.controller.handle(
		new Request(artifactUrl({ ...valid, buildId: 'other-build' }))
	);
	expect(wrongBuild.status).toBe(404);

	const wrongHash = await f.controller.handle(
		new Request(artifactUrl({ ...valid, sha256: '0'.repeat(64) }))
	);
	expect(wrongHash.status).toBe(404);

	f.git.lfs.set(valid.sha256, png('tampered'));
	const tampered = await f.controller.handle(new Request(artifactUrl(valid)));
	expect(tampered.status).toBe(404);

	const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
	const jpegFixture = evidenceFixture({ screens: jpeg });
	const jpegRes = await jpegFixture.controller.handle(
		new Request(
			artifactUrl({
				...valid,
				commit: jpegFixture.commits.changed,
				sha256: sha256(jpeg)
			})
		)
	);
	expect(jpegRes.status).toBe(404);
});

test('proof endpoints validate query fields, target kind, method and revision staleness', async () => {
	const f = evidenceFixture();
	const base = {
		branch: 'verified',
		commit: f.commits.changed,
		mode: 'current',
		targetId: page
	};

	expect(
		(await f.controller.handle(new Request(catalogUrl({ ...base, commit: 'bad' })))).status
	).toBe(400);
	expect(
		(await f.controller.handle(new Request(catalogUrl({ ...base, targetId: '../secret' })))).status
	).toBe(400);
	expect(
		(await f.controller.handle(new Request(catalogUrl({ ...base, targetId: clock })))).status
	).toBe(404);

	const stale = await f.controller.handle(
		new Request(catalogUrl({ ...base, branch: 'main', mode: 'current' }))
	);
	expect(stale.status).toBe(409);

	const missingBuild = await f.controller.handle(
		new Request(
			`${origin}/api/projects/${project.id}/proof/artifact?` +
				new URLSearchParams({
					...base,
					state: 'default',
					viewport: 'desktop',
					sha256: 'a'.repeat(64)
				}).toString()
		)
	);
	expect(missingBuild.status).toBe(400);

	const post = await f.controller.handle(new Request(catalogUrl(base), { method: 'POST' }));
	expect(post.status).toBe(405);

	const extra = await f.controller.handle(
		new Request(`${origin}/api/projects/${project.id}/proof/other?${new URLSearchParams(base)}`)
	);
	expect(extra.status).toBe(404);
});

test('mock/fixture screenshots, non-PNG records and mismatched capture revisions are excluded', async () => {
	const f = evidenceFixture();
	const query: ProofQuery = {
		branch: 'verified',
		commit: f.commits.changed,
		mode: 'current',
		targetId: page
	};
	const evidence = await f.projection.evidence(actor, project.id, { ...query, entityId: page });

	const cloneWith = (patch: (copy: EntityEvidenceResult) => void): EntityEvidenceResult => {
		const copy = structuredClone(evidence);
		patch(copy);
		return copy;
	};

	const mockProvenance = cloneWith((copy) => {
		copy.evidence.after.captures[0].capture.provenance = 'fixture';
	});
	expect(proofEntries(mockProvenance, query, 'pages')).toEqual([]);

	const nonPngMedia = cloneWith((copy) => {
		copy.evidence.after.captures[0].capture.mediaType = 'image/jpeg';
	});
	expect(proofEntries(nonPngMedia, query, 'pages')).toEqual([]);

	const wrongRevision = cloneWith((copy) => {
		copy.evidence.after.captures[0].capture.server = {
			buildId: 'fixture-build',
			revision: f.commits.root
		};
	});
	expect(proofEntries(wrongRevision, query, 'pages')).toEqual([]);
	expect(() =>
		proofEntry(
			wrongRevision,
			{
				...query,
				state: 'default',
				buildId: 'fixture-build',
				viewport: 'desktop',
				sha256: evidence.evidence.after.captures[0].capture.sha256
			},
			'pages'
		)
	).toThrow();

	const identityMismatch = cloneWith((copy) => {
		copy.identity.sourceCommit = f.commits.root;
	});
	expect(
		await refusal(Promise.resolve().then(() => proofEntries(identityMismatch, query, 'pages')))
	).toBe('revision-mismatch');
});

test('verifyProofArtifact rejects non-PNG bytes and SHA-256 mismatch', async () => {
	const realPng = png('ok');
	const hash = sha256(realPng);
	const ok = await verifyProofArtifact(
		{ bytes: realPng, mediaType: 'image/png', sha256: hash },
		hash
	);
	expect(ok.bytes).toEqual(realPng);

	const notPng = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70]);
	expect(
		await refusal(
			verifyProofArtifact(
				{ bytes: notPng, mediaType: 'image/png', sha256: sha256(notPng) },
				sha256(notPng)
			)
		)
	).toBe('artifact-refused');

	expect(
		await refusal(
			verifyProofArtifact(
				{ bytes: png('different'), mediaType: 'image/png', sha256: hash },
				hash
			)
		)
	).toBe('artifact-corrupt');
});

// @harness-uid u_proofapi03
import type { Context } from './HubApiController.types';
import type {
	ProofArtifactQuery,
	ProofQuery
} from '../hub-projection-service/hub-proof-service/hubProof.types';
import { hubHttp } from '../../../../utils/networking-security/hub-http/hubHttp';
import { hubFail } from '../../../../utils/development-tooling/hubJson';

const targetPattern = /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/;
const namePattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const buildPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const commitPattern = /^[a-f0-9]{40}$/;
const sha256Pattern = /^[a-f0-9]{64}$/;

/**
 * Signed-in proof reads: `GET …/proof` lists the actual Playwright PNG captures that stand as
 * proof for one page or component; `GET …/proof/artifact` serves the bytes of one listed
 * proof. The caller is authenticated and project membership is enforced by the projection.
 * No field is ever used as a path: target, state, build and viewport are matched against the
 * catalog entries the server derives, and the hash and PNG signature are verified.
 */
export async function hubProofRead(context: Context, parts: string[]): Promise<Response> {
	const { actor, projectId, request, projection } = context;
	if (request.method !== 'GET') return hubHttp({ error: 'method-denied' }, 405);
	const fields = new URL(request.url).searchParams;
	const query = proofQuery(fields);
	if (parts[4] === 'artifact' && parts.length === 5) {
		const artifact = await projection.proofArtifact(actor, projectId, artifactQuery(fields, query));
		return new Response(new Uint8Array(artifact.bytes), {
			headers: {
				'Content-Type': artifact.mediaType,
				'Cache-Control': 'no-store',
				'Referrer-Policy': 'no-referrer',
				'X-Content-Type-Options': 'nosniff',
				'X-Content-Sha256': artifact.sha256
			}
		});
	}
	if (parts.length !== 4) return hubHttp({ error: 'not-found' }, 404);
	return hubHttp(await projection.proofCatalog(actor, projectId, query));
}

function proofQuery(fields: URLSearchParams): ProofQuery {
	const commit = fields.get('commit') ?? '';
	const targetId = fields.get('targetId') ?? '';
	if (!commitPattern.test(commit) || !targetPattern.test(targetId))
		return hubFail('invalid-input');
	return { branch: parseBranch(fields), commit, mode: parseMode(fields), targetId };
}

function parseBranch(fields: URLSearchParams): string {
	const branch = fields.get('branch') ?? '';
	if (!branch || branch.length > 255) return hubFail('invalid-input');
	return branch;
}

function parseMode(fields: URLSearchParams): ProofQuery['mode'] {
	const mode = fields.get('mode') ?? 'commit';
	if (mode !== 'current' && mode !== 'commit') return hubFail('invalid-input');
	return mode;
}

function parseSide(fields: URLSearchParams): ProofArtifactQuery['side'] {
	const side = fields.get('side');
	if (side === null || side === '') return undefined;
	if (side !== 'before' && side !== 'after') return hubFail('invalid-input');
	return side;
}

function artifactQuery(fields: URLSearchParams, query: ProofQuery): ProofArtifactQuery {
	const state = safeToken(fields.get('state'), namePattern);
	const buildId = safeToken(fields.get('buildId'), buildPattern);
	const viewport = safeToken(fields.get('viewport'), namePattern);
	const sha256 = fields.get('sha256') ?? '';
	if (!state || !buildId || !viewport || !sha256Pattern.test(sha256))
		return hubFail('invalid-input');
	const side = parseSide(fields);
	return side
		? { ...query, state, buildId, viewport, sha256, side }
		: { ...query, state, buildId, viewport, sha256 };
}

function safeToken(value: string | null, pattern: RegExp): string | null {
	return value && pattern.test(value) && !value.includes('..') ? value : null;
}

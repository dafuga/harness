import type { SealedChainEntry } from '../../../../../remote/src/models/networking-security/Sealed.types';
import type { ChainRow } from './syncChain.types';
import type { DeviceChange } from './syncDevices.types';
import type { SyncCall } from './syncPolicy.types';
import type { EnrollmentPublication } from './syncEnrollmentDecision.types';
import { sealedChain } from '../../../../../remote/src/utils/networking-security/sealedChain';
import { chainEntryHash } from '../../../../../remote/src/utils/networking-security/sealedChainEntry';
import { isEntry } from './syncChain';
import { asGrant } from './syncGrants';
import { fromBase64Url } from './syncBase64';
import { readSyncJson, syncJson, syncProblem } from './syncHttp';
import { matchesDeviceChange, verifyEnrollmentPublication } from './syncDeviceGrants';
import { requireEnrollmentApprover } from './syncDeviceSession';
import { isEnrollmentId } from './syncEnroll';
import {
	insertEnrollmentApproval,
	mirrorEnrollmentDecision,
	readEnrollmentDecision,
	reviewEnrollmentPublication,
	unavailableEnrollment
} from './syncEnrollmentDecision';

const maxHistory = 2048;
const maxStatements = 96;

function readChange(value: unknown, call: SyncCall): DeviceChange | null {
	if (!value || typeof value !== 'object') return null;
	const { entries, grants, enrollment, signature } = value as Record<string, unknown>;
	const mailbox = readSignedMailbox(enrollment, signature);
	if (!mailbox) return null;
	if (!Array.isArray(entries) || !entries.length || !Array.isArray(grants)) return null;
	if (entries.length + grants.length > maxStatements) return null;
	if (
		!entries.every(
			(entry) => isEntry(entry) && Object.keys(entry).length === 6 && entry.by === call.device
		)
	)
		return null;
	const wrapped = grants.map((grant) => asGrant(grant, call.account));
	if (
		wrapped.some(
			(grant) =>
				!grant || fromBase64Url(grant.ct)?.length !== 80 || fromBase64Url(grant.enc)?.[0] !== 4
		)
	)
		return null;
	return {
		entries: entries as SealedChainEntry[],
		grants: wrapped as DeviceChange['grants'],
		...mailbox
	};
}

function readSignedMailbox(enrollment: unknown, signature: unknown) {
	if (enrollment === undefined && signature === undefined) return {};
	if (!isEnrollmentId(enrollment) || typeof signature !== 'string' || signature.length !== 86)
		return null;
	return { enrollment, signature };
}

/** Publishes an existing admin's signed change and HPKE grants in a single D1 transaction. */
export async function changeDevices(call: SyncCall): Promise<Response> {
	const change = readChange(await readSyncJson(call.request, 256 * 1024), call);
	if (!change) return syncProblem(400, 'invalid-input');
	const stored = await deviceHistory(call);
	if (!stored) return syncProblem(409, 'chain-too-long');
	const start = change.entries[0].seq;
	const lastStart = Math.min(stored.length, maxHistory - change.entries.length);
	if (start <= 0 || start > lastStart) return syncProblem(409, 'chain-conflict');
	const head = await verifyDeviceChange(call, change, stored.slice(0, start));
	if (head instanceof Response) return head;
	const replay = start < stored.length;
	const decision = await prepareEnrollment(call, change, head.hash, replay);
	if (decision instanceof Response) return decision;
	if (replay) return retry(call, change, stored, head);
	return publish(call, change, head, decision);
}

async function deviceHistory(call: SyncCall): Promise<SealedChainEntry[] | null> {
	const rows = await call.deps.db
		.prepare('SELECT seq, entry FROM sealed_chain WHERE account = ? ORDER BY seq LIMIT ?')
		.bind(call.account, maxHistory + 1)
		.all<ChainRow>();
	if (rows.results.length > maxHistory) return null;
	return rows.results.map(({ entry }) => JSON.parse(entry) as SealedChainEntry);
}

async function verifyDeviceChange(
	call: SyncCall,
	change: DeviceChange,
	prefix: SealedChainEntry[]
) {
	try {
		const account = { account: call.account };
		const before = await sealedChain(prefix, account);
		if (change.entries[0].prev !== before.head) return syncProblem(409, 'chain-conflict');
		const after = await sealedChain([...prefix, ...change.entries], account);
		if (!matchesDeviceChange(change, before, after, call.device))
			return syncProblem(400, 'invalid-change');
		if (change.enrollment && !(await verifyEnrollmentPublication(change, before, call.device)))
			return syncProblem(400, 'invalid-change');
		return { seq: after.seq, hash: after.head };
	} catch {
		return syncProblem(400, 'invalid-change');
	}
}

async function prepareEnrollment(
	call: SyncCall,
	change: DeviceChange,
	hash: string,
	replay: boolean
) {
	const id = change.enrollment;
	if (!id) return;
	const [entry] = change.entries;
	if (entry.body.type !== 'enroll') return syncProblem(400, 'invalid-change');
	const refusal = await requireEnrollmentApprover(call, true);
	if (refusal) return refusal;
	const prior = await readEnrollmentDecision(call, id);
	if (replay) {
		if (prior?.entry_hash === hash && prior.approver === call.device) return;
		return unavailableEnrollment();
	}
	if (prior) return unavailableEnrollment();
	const { deviceId: recipient, kemPublic, signingPublic } = entry.body.device;
	const decision: EnrollmentPublication = {
		kind: 'publish',
		hash,
		recipient,
		kemPublic,
		signingPublic
	};
	return (await reviewEnrollmentPublication(call, id, decision)) ?? { id, decision };
}

async function retry(
	call: SyncCall,
	change: DeviceChange,
	stored: SealedChainEntry[],
	head: { seq: number; hash: string }
): Promise<Response> {
	const last = stored[head.seq];
	if (!last || (await chainEntryHash(last)) !== head.hash)
		return syncProblem(409, 'chain-conflict');
	const owned = await Promise.all(
		change.grants.map(async ({ scope, epoch, device }) =>
			call.deps.db
				.prepare(
					'SELECT grant_body FROM sealed_grants WHERE account = ? AND scope = ? AND epoch = ? AND device = ?'
				)
				.bind(call.account, scope, epoch, device)
				.first<string>('grant_body')
		)
	);
	if (owned.some((grant, index) => grant !== JSON.stringify(change.grants[index])))
		return syncProblem(409, 'chain-conflict');
	return syncJson(head);
}

async function publish(
	call: SyncCall,
	change: DeviceChange,
	head: { seq: number; hash: string },
	enrollment: { id: string; decision: EnrollmentPublication } | undefined
): Promise<Response> {
	const { db, now } = call.deps;
	const chain = db.prepare(
		'INSERT INTO sealed_chain (account, seq, hash, entry, created_at) VALUES (?, ?, ?, ?, ?)'
	);
	const grant = db.prepare(
		'INSERT INTO sealed_grants (account, scope, epoch, device, grant_body, created_at) VALUES (?, ?, ?, ?, ?, ?)'
	);
	const entries = await Promise.all(
		change.entries.map(async (entry) =>
			chain.bind(call.account, entry.seq, await chainEntryHash(entry), JSON.stringify(entry), now)
		)
	);
	const grants = change.grants.map((item) =>
		grant.bind(call.account, item.scope, item.epoch, item.device, JSON.stringify(item), now)
	);
	const decisions = enrollment
		? [insertEnrollmentApproval(call, enrollment.id, head.hash, change)]
		: [];
	try {
		await db.batch([...decisions, ...entries, ...grants]);
	} catch (error) {
		if (!(error instanceof Error) || !error.message.includes('UNIQUE constraint failed'))
			throw error;
		return syncProblem(409, 'chain-conflict');
	}
	if (enrollment) await mirrorEnrollmentDecision(call, enrollment.id, enrollment.decision);
	return syncJson(head, 201);
}

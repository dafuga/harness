import type {
	EnrollmentDecision,
	EnrollStep
} from '../../../../../relay/src/lib/networking-security/sync/SyncEnrollments.types';
import type { SyncCall } from './syncPolicy.types';
import type { DeviceChange } from './syncDevices.types';
import type {
	EnrollmentPublication,
	MailboxReview,
	StoredDecision
} from './syncEnrollmentDecision.types';
import { askAccount } from './syncAccount';
import { readAccountChain } from './syncDeviceSession';
import { syncJson, syncProblem } from './syncHttp';

export function readEnrollmentDecision(call: SyncCall, id: string) {
	return call.deps.db
		.prepare(
			'SELECT approver, entry_hash, publication FROM sealed_enrollment_decisions WHERE account = ? AND request_id = ?'
		)
		.bind(call.account, id)
		.first<StoredDecision>();
}

/** This statement belongs in the same batch as the signed entry and its grants. */
export function insertEnrollmentApproval(
	call: SyncCall,
	id: string,
	hash: string,
	change: DeviceChange
) {
	const publication = JSON.stringify({ signature: change.signature, grants: change.grants });
	return call.deps.db
		.prepare(
			`INSERT INTO sealed_enrollment_decisions
			(account, request_id, approver, entry_hash, publication, created_at) VALUES (?, ?, ?, ?, ?, ?)`
		)
		.bind(call.account, id, call.device, hash, publication, call.deps.now);
}

export async function reviewEnrollmentPublication(
	call: SyncCall,
	id: string,
	choice: EnrollmentPublication
): Promise<Response | undefined> {
	const review = await readReview(call, id);
	if (review instanceof Response) return review;
	const [opening, claim, reveal] = review.steps;
	if (!reveal || claim.by !== call.device || opening.by !== choice.recipient)
		return unavailableEnrollment();
	const keys = JSON.parse(opening.body);
	if (keys.kemPublic !== choice.kemPublic || keys.signingPublic !== choice.signingPublic)
		return unavailableEnrollment();
}

export async function denyEnrollment(call: SyncCall, id: string): Promise<Response> {
	const prior = await readEnrollmentDecision(call, id);
	if (prior) return denialResult(prior);
	const chain = await readAccountChain(call.deps.db, call.account);
	const admin = chain?.devices[call.device];
	if (!chain || !admin?.active || admin.role !== 'admin')
		return syncProblem(403, 'device-approval-required');
	const review = await readReview(call, id);
	if (review instanceof Response) {
		const winner = await readEnrollmentDecision(call, id);
		return winner ? denialResult(winner) : review;
	}
	const result = await call.deps.db
		.prepare(
			`INSERT OR IGNORE INTO sealed_enrollment_decisions
			(account, request_id, approver, entry_hash, created_at)
			SELECT ?1, ?2, ?3, NULL, ?4
			WHERE ?5 = (SELECT hash FROM sealed_chain WHERE account = ?1 ORDER BY seq DESC LIMIT 1)`
		)
		.bind(call.account, id, call.device, call.deps.now, chain.head)
		.run();
	if (!result.meta.changes) return denialResult(await readEnrollmentDecision(call, id));
	await mirrorEnrollmentDecision(call, id, { kind: 'deny' });
	return syncJson({ denied: true }, 201);
}

function denialResult(decision: StoredDecision | null): Response {
	return decision?.entry_hash === null ? syncJson({ denied: true }) : unavailableEnrollment();
}

async function readReview(call: SyncCall, id: string): Promise<MailboxReview | Response> {
	const answer = askAccount(call, '/enroll/' + id, {
		headers: { 'X-Harness-Enrollment-Reviewer': 'active' }
	});
	if (!answer) return syncProblem(503, 'unavailable');
	const reply = await answer;
	if (!reply.ok) {
		await reply.body?.cancel();
		return unavailableEnrollment();
	}
	const view = (await reply.json()) as MailboxReview;
	if (view.denied || view.steps.length >= 4 || view.steps[0]?.by === call.device)
		return unavailableEnrollment();
	return view;
}

/** The database owns terminal state. The relay copy keeps inbox limits and notifications current. */
export async function mirrorEnrollmentDecision(
	call: SyncCall,
	id: string,
	choice: EnrollmentDecision
) {
	try {
		const answer = await askAccount(call, '/enroll/' + id, {
			method: 'POST',
			body: JSON.stringify({ by: call.device, body: '{}', decision: choice })
		});
		await answer?.body?.cancel();
	} catch {
		// The Hub can return the committed result when the relay is reachable again.
	}
}

export function enrollmentReceipt(approver: string, entryHash: string): EnrollStep {
	return { n: 3, by: approver, body: JSON.stringify({ entryHash }) };
}

export function unavailableEnrollment(): Response {
	return syncProblem(409, 'enrollment-unavailable');
}

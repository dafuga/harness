import { appsServerFail, authorizeScopedProject, normAppsEnv } from './AppsServerFactory';
import type {
	AppsApprovalRecord,
	AppsReleaseIntent,
	AppsReleaseIntentInput,
	AppsReleaseOutcome,
	AppsReleaseOutcomeInput,
	AppsServerResult
} from './AppsServerFactory.types';

const PREV: Record<string, string | null> = {
	development: null,
	preview: 'development',
	staging: 'development',
	production: 'staging'
};
const VERSION_RE = /^v?\d+\.\d+(?:\.\d+)?(?:-[A-Za-z0-9.-]+)?$/;
const KEY_RE = /^[A-Za-z0-9._:-]{8,128}$/;

function hashKey(value: string): string {
	let hash = 5381;
	for (let i = 0; i < value.length; i++) hash = (((hash << 5) + hash) ^ value.charCodeAt(i)) >>> 0;
	return hash.toString(36);
}

const approvalValid = (a: AppsApprovalRecord | null | undefined, env: string, version: string) =>
	Boolean(
		a?.approved &&
		a.approvedBy.trim() &&
		normAppsEnv(a.environment) === env &&
		a.version.trim() === version
	);

const intentMatches = (prior: AppsReleaseIntent, projectId: string, i: AppsReleaseIntentInput) =>
	prior.projectId === projectId &&
	prior.action === i.action &&
	prior.environment === normAppsEnv(i.environment) &&
	prior.versionToRelease === i.versionToRelease.trim() &&
	prior.expectedRevision === i.expectedRevision.trim();

/** Computes the deterministic idempotency key for a release intent request. */
export function deriveReleaseIdempotencyKey(
	input: Pick<
		AppsReleaseIntentInput,
		| 'project'
		| 'action'
		| 'environment'
		| 'versionToRelease'
		| 'expectedRevision'
		| 'idempotencyKey'
	>
): string {
	const supplied = input.idempotencyKey?.trim();
	if (supplied && KEY_RE.test(supplied)) return supplied;
	const parts = [
		input.project?.id ?? 'x',
		input.action,
		normAppsEnv(input.environment),
		input.versionToRelease.trim(),
		input.expectedRevision.trim()
	];
	return `apps-${hashKey(parts.join('|'))}`;
}

/** Prepares a typed open, start, or release intent with no real production action or live IO. */
export function prepareReleaseIntent(
	input: AppsReleaseIntentInput
): AppsServerResult<AppsReleaseIntent> {
	const auth = authorizeScopedProject(input.project, input.actorId);
	if (!auth.ok) return auth;
	const env = normAppsEnv(input.environment);
	const target = auth.data.environments.find((e) => normAppsEnv(e.environment) === env);
	if (!target) return appsServerFail('NOT_LIVE', 'Target environment does not exist.');
	const version = input.versionToRelease.trim();
	if (!VERSION_RE.test(version)) {
		return appsServerFail('NEW_VERSION_DOES_NOT_START', 'Version to release is invalid.');
	}
	const key = deriveReleaseIdempotencyKey({
		...input,
		environment: env,
		versionToRelease: version
	});
	const prior = input.existingIntents?.[key];
	if (prior) {
		return intentMatches(prior, auth.data.id, input)
			? { ok: true, data: { ...prior, replayed: true } }
			: appsServerFail('REVISION_CONFLICT', 'Idempotency key was reused with different inputs.');
	}
	return buildFreshIntent(auth.data, target.version, input, { env, version, key });
}

function buildFreshIntent(
	project: NonNullable<AppsReleaseIntentInput['project']>,
	previousVersion: string,
	input: AppsReleaseIntentInput,
	meta: { env: string; version: string; key: string }
): AppsServerResult<AppsReleaseIntent> {
	const expectedRevision = input.expectedRevision.trim();
	if (expectedRevision !== project.revision) {
		return appsServerFail('REVISION_CONFLICT', 'Expected revision does not match current release.');
	}
	const approvedBy = approvalValid(input.approval, meta.env, meta.version)
		? input.approval!.approvedBy.trim()
		: null;
	if (meta.env === 'production' && input.action !== 'open' && !approvedBy) {
		return appsServerFail(
			'PRODUCTION_APPROVAL_REQUIRED',
			'Production release requires explicit approval.'
		);
	}
	const base = `/api/projects/${encodeURIComponent(project.id)}/apps/${encodeURIComponent(meta.env)}`;
	return {
		ok: true,
		data: {
			action: input.action,
			method: 'POST',
			endpoint: `${base}/${input.action}`,
			projectId: project.id,
			environment: meta.env,
			sourceEnvironment: PREV[meta.env] ?? null,
			versionToRelease: meta.version,
			previousVersion: previousVersion.trim() || null,
			expectedRevision,
			currentRevision: project.revision,
			idempotencyKey: meta.key,
			approvedBy,
			replayed: false,
			typedIntentOnly: true,
			liveCall: false,
			executedProductionAction: false
		}
	};
}

const outcomeMatches = (prior: AppsReleaseOutcome, intent: AppsReleaseIntent) =>
	prior.projectId === intent.projectId &&
	prior.environment === intent.environment &&
	prior.versionToRelease === intent.versionToRelease;

function decideFreshOutcome(input: AppsReleaseOutcomeInput): AppsServerResult<AppsReleaseOutcome> {
	const { intent } = input;
	if (input.refused === true) {
		const who = input.refusedBy?.trim() || null;
		const message = `Release refused for ${intent.environment}${who ? ` by ${who}` : ''}.`;
		return { ok: true, data: makeOutcome(intent, 'refused', who, message) };
	}
	if (intent.environment === 'production' && !intent.approvedBy) {
		return appsServerFail(
			'PRODUCTION_APPROVAL_REQUIRED',
			'Production release requires explicit approval.'
		);
	}
	if (input.newVersionStarts === false) {
		const message = intent.previousVersion
			? `New version ${intent.versionToRelease} did not start; restored ${intent.previousVersion}.`
			: `New version ${intent.versionToRelease} did not start; rollback recorded.`;
		return appsServerFail(
			'NEW_VERSION_DOES_NOT_START',
			message,
			makeOutcome(intent, 'rolled-back', intent.approvedBy, message)
		);
	}
	const message = `Release ${intent.versionToRelease} recorded for ${intent.environment} (intent only).`;
	return { ok: true, data: makeOutcome(intent, 'released', intent.approvedBy, message) };
}

/** Records a typed release outcome, putting the previous version back if the new one fails to start. */
export function recordReleaseOutcome(
	input: AppsReleaseOutcomeInput
): AppsServerResult<AppsReleaseOutcome> {
	const { intent } = input;
	const prior = input.existingOutcomes?.[intent.idempotencyKey];
	if (prior) {
		return outcomeMatches(prior, intent)
			? { ok: true, data: { ...prior, replayed: true } }
			: appsServerFail('REVISION_CONFLICT', 'Idempotency key conflicts with an earlier outcome.');
	}
	if (intent.expectedRevision !== intent.currentRevision) {
		return appsServerFail('REVISION_CONFLICT', 'Expected revision does not match current release.');
	}
	return decideFreshOutcome(input);
}

function makeOutcome(
	intent: AppsReleaseIntent,
	outcome: 'released' | 'refused' | 'rolled-back',
	decidedBy: string | null,
	message: string
): AppsReleaseOutcome {
	const rolledBack = outcome === 'rolled-back';
	const restoredVersion = rolledBack ? intent.previousVersion : null;
	const liveVersion = outcome === 'released' ? intent.versionToRelease : intent.previousVersion;
	return {
		projectId: intent.projectId,
		environment: intent.environment,
		versionToRelease: intent.versionToRelease,
		previousVersion: intent.previousVersion,
		expectedRevision: intent.expectedRevision,
		currentRevision: intent.currentRevision,
		idempotencyKey: intent.idempotencyKey,
		approvedBy: intent.approvedBy,
		replayed: false,
		typedIntentOnly: true,
		recordedOnly: true,
		liveCall: false,
		executedProductionAction: false,
		liveVersion,
		outcome,
		decidedBy,
		rolledBack,
		restoredVersion,
		errorCode: rolledBack ? 'NEW_VERSION_DOES_NOT_START' : null,
		message
	};
}

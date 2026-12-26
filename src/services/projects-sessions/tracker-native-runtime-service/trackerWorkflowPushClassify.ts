// @harness-uid u_bl6xl2h4a3
import type {
	TrustedWorkflowPushMap,
	WorkflowPushAuthEntry
} from './trackerWorkflowPushProbe.types';

const appIdentityPattern = /(?:\[bot\]$|^app\/)/i;

export interface WorkflowPushClassificationInput {
	readonly repo: string;
	readonly identity?: string;
	readonly scopes?: readonly string[];
	readonly isAppHelper: boolean;
	readonly trusted?: TrustedWorkflowPushMap;
}

/** @pure Classify workflow-file push authorization for one exact repository and push identity. */
export function classifyWorkflowPush(
	input: WorkflowPushClassificationInput
): WorkflowPushAuthEntry {
	const { repo, identity, scopes, isAppHelper, trusted } = input;
	const rule = trusted?.[repo] ?? trusted?.[repo.toLowerCase()];
	if (rule) return classifyTrustedRule(repo, identity, rule);
	if (isAppHelper || isAppIdentity(identity)) return appDeniedEntry(repo, identity);
	if (scopes && identity) return classifyOauthScopes(repo, identity, scopes);
	return {
		repo,
		identity: identity ?? 'unknown',
		state: 'unknown',
		source: 'unverified',
		detail: 'workflow-file push authorization is unknown for this repository and push identity'
	};
}

function isAppIdentity(identity?: string): boolean {
	return Boolean(identity && appIdentityPattern.test(identity));
}

function appDeniedEntry(repo: string, identity?: string): WorkflowPushAuthEntry {
	return {
		repo,
		identity: identity ?? 'github-app',
		state: 'denied',
		source: 'github-app',
		detail: 'GitHub App push identity lacks verified workflows:write authorization'
	};
}

function classifyOauthScopes(
	repo: string,
	identity: string,
	scopes: readonly string[]
): WorkflowPushAuthEntry {
	return scopes.includes('workflow')
		? { repo, identity, state: 'authorized', source: 'oauth-scope' }
		: {
				repo,
				identity,
				state: 'denied',
				source: 'oauth-scope',
				detail: 'GitHub OAuth token does not include workflow scope'
			};
}

function classifyTrustedRule(
	repo: string,
	identity: string | undefined,
	rule: NonNullable<TrustedWorkflowPushMap[string]>
): WorkflowPushAuthEntry {
	if (rule.state !== 'authorized') {
		return {
			repo,
			identity: identity ?? rule.identity,
			state: rule.state,
			source: 'trusted-metadata',
			detail: rule.detail
		};
	}
	if (!identity) {
		return {
			repo,
			identity: 'unknown',
			state: 'unknown',
			source: 'unverified',
			detail: `cannot confirm active push identity matches trusted identity ${rule.identity}`
		};
	}
	if (identity.toLowerCase() !== rule.identity.toLowerCase()) {
		return {
			repo,
			identity,
			state: 'denied',
			source: 'trusted-metadata',
			detail: `active push identity ${identity} does not match trusted identity ${rule.identity}`
		};
	}
	return { repo, identity, state: 'authorized', source: 'trusted-metadata', detail: rule.detail };
}

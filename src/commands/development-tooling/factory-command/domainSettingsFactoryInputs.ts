// @harness-uid u_kw7hf3onif
import type { DomainFactoryInput } from './domainFactoryInputs.types';

export const settingsDomainFactoryInput: DomainFactoryInput = {
	domain: 'Settings',
	factory: 'SettingsFactory',
	summary:
		'Owns account and session: auth status and sign-in, linked devices, and the Work/Personal scope setting.',
	consumers: [
		'packages/reports/src/built/pages/HubSettingsPage.svelte',
		'packages/hub/src/routes/(accounts-access)/devices/+page.svelte'
	],
	supersedes: ['HubSettingsPageFactory', 'HubpersonalFactory'],
	notes: [
		'Account includes Session: status, challenge, Google, email proof, native handoff and logout.'
	],
	steps: [
		{
			id: 'read-session',
			port: 'session',
			apiRequest: 'GET /api/auth/status',
			mock: 'fixture',
			label: 'Read the signed-in auth status for the account header.',
			server: 'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:status',
			client: 'packages/hub/src/utils/accounts-access/browserAuth.ts:status',
			inputs: [],
			outputs: ['session']
		},
		{
			id: 'sign-in-google',
			port: 'session',
			apiRequest: 'POST /api/auth/google',
			mock: 'fixture',
			label: 'Sign in with a Google credential and csrf token.',
			server: 'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:google',
			client: 'packages/hub/src/utils/accounts-access/browserAuth.ts:google',
			inputs: ['credential', 'csrf'],
			outputs: ['session']
		},
		{
			id: 'start-email-sign-in',
			port: 'challenge',
			apiRequest: 'POST /api/auth/email/start',
			mock: 'fixture',
			label: 'Start email proof sign-in for an address.',
			server:
				'packages/hub/src/lib/verification-evidence/server/auth/EmailProofController.ts:start',
			client: 'packages/hub/src/utils/accounts-access/browserAuth.ts:emailStart',
			inputs: ['email'],
			outputs: ['challenge']
		},
		{
			id: 'verify-email-sign-in',
			port: 'session',
			apiRequest: 'POST /api/auth/email/verify',
			mock: 'fixture',
			label: 'Verify the emailed sign-in code.',
			server:
				'packages/hub/src/lib/verification-evidence/server/auth/EmailProofController.ts:verify',
			client: 'packages/hub/src/utils/accounts-access/browserAuth.ts:emailVerify',
			inputs: ['code'],
			outputs: ['session']
		},
		{
			id: 'sign-out',
			port: 'ok',
			apiRequest: 'POST /api/auth/logout',
			mock: 'fixture',
			label: 'End the current session.',
			server: 'packages/hub/src/lib/verification-evidence/server/auth/HubAuthController.ts:logout',
			client: 'packages/hub/src/utils/accounts-access/browserAuth.ts:logout',
			inputs: [],
			outputs: ['ok']
		},
		{
			id: 'read-devices',
			port: 'devices',
			apiRequest: 'GET /api/account/devices',
			mock: 'fixture',
			label: 'List devices linked to the account.',
			server:
				'packages/hub/src/lib/verification-evidence/server/auth/NativeHandoffController.ts:devices',
			client: 'packages/hub/src/routes/(accounts-access)/devices/+page.svelte',
			inputs: [],
			outputs: ['devices']
		},
		{
			id: 'remove-device',
			port: 'ok',
			apiRequest: 'POST /api/account/devices',
			mock: 'fixture',
			label: 'Remove one linked device by id.',
			server:
				'packages/hub/src/lib/verification-evidence/server/auth/NativeHandoffController.ts:removeDevice',
			client: 'packages/hub/src/routes/(accounts-access)/devices/+page.svelte',
			inputs: ['deviceId'],
			outputs: ['ok']
		},
		{
			id: 'set-scope',
			port: 'scope',
			apiRequest: 'POST /api/hub-personal',
			mock: 'fixture',
			label: 'Set the Work/Personal/Both scope on the personal snapshot.',
			server: 'packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts:servePersonal',
			client: 'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
			inputs: ['scope'],
			outputs: ['scope']
		},
		{
			id: 'read-provider-preference',
			port: 'providerPreference',
			apiRequest: 'GET /api/hub-home',
			mock: 'fixture',
			label: 'Read the model provider preference carried by the home snapshot.',
			server: 'packages/hub/src/routes/api/hub-home/homePolicy.ts:serveHubHome',
			client: 'packages/hub/src/components/projects-sessions/hubHomeClient.ts:readHome',
			inputs: ['snapshot'],
			outputs: ['providerPreference']
		},
		{
			id: 'present-setting',
			port: 'setting',
			apiRequest: 'local only',
			mock: 'local-fake',
			label: 'Present one setting label and value with its availability reason.',
			server: 'client derivation (no server call)',
			client: 'packages/reports/src/built/pages/HubSettingsPage.svelte',
			inputs: ['setting'],
			outputs: ['present']
		}
	]
};

import { isDeepStrictEqual } from 'node:util';
const authRequests = new Map([
	['OpenAgentChat','POST /api/hub-home/chat'],
	['SetScope', 'POST /api/hub-personal'],
	['ReadProject', 'GET /api/projects/:projectId'],
	['ListProjects', 'GET /api/projects'],
	['SubmitFeedback', 'POST /api/feedback'],
	['SendChiefMessage', 'POST /api/hub-home/chat'],
	['ReadSession', 'GET /api/auth/status'],
	['SignInGoogle', 'POST /api/auth/google'],
	['SignOut', 'POST /api/auth/logout'],
	['ReadDevices', 'GET /api/account/devices']
]);
export function authBrief(name: string) {
	const endpoint = authRequests.get(name);
	if (!endpoint) return '';
	const [method, path] = endpoint.split(' ');
	if (name === 'SetScope')
		return 'Accept scope only, one of work, personal, both in lowercase. Return exactly {request:{method:"POST",path:"/api/hub-personal",body:{action:"set-scope",scope}}}. Reject invalid or unexpected inputs. Never simulate a saved result.';
	if (name === 'OpenAgentChat')
		return 'Return exactly {request:{method:"POST",path:"/api/hub-home/chat",body:{kind:"message",question:null,id,agentId,itemId,runId,text}}}. No type property. Use caller fields unchanged. Require nonblank strings, UUID id, runId computer#positiveNumber and text up to 2000 chars. Use valid sample id 3c2b495a-63bb-4d47-8977-716753fa71d4 and runId laptop#123. Never send HTTP yourself.';
	if (name === 'ReadProject')
		return 'Use only projectId (validated nonempty safe slug), no supplied identity. Return exactly {request:{method:"GET",path:"/api/projects/"+encodeURIComponent(projectId),body:null}}. Reject invalid input. Only the authenticated browserProjects client may obtain a project.';
	const body =
		(
			{
				SignInGoogle: '{credential,csrf}',
				SubmitFeedback: '{screenshot,note,path}',
				SendChiefMessage: '{id,agentId:"cos",itemId:"cos",kind:"message",question:null,text}'
			} as Record<string, string>
		)[name] ?? 'null';
	return (
		'Return exactly {request:{method:"' +
		method +
		'",path:"' +
		path +
		'",body:' +
		body +
		'}} using the input values unchanged. Reject missing required keys, invalid types and unexpected keys as MALFORMED_REQUEST. The signed-in client executes the request. Only the real server may authenticate. Never manufacture a response or session.'
	);
}
export async function authOperationIssue(
	name: string,
	fn: (input: Record<string, unknown>) => Promise<unknown>
) {
	const endpoint = authRequests.get(name);
	if (!endpoint) return undefined;
	const [method, pattern] = endpoint.split(' ');
	const path = pattern.replace(':projectId', 'harness-test');
	const samples: Record<string, Record<string, unknown>> = {
		OpenAgentChat: {id:'3c2b495a-63bb-4d47-8977-716753fa71d4',agentId:'agent',itemId:'task',runId:'laptop#123',text:'Status?'},
		SetScope: { scope: 'personal' },
		SignInGoogle: { credential: 'test-provider-assertion', csrf: 'test-form-nonce' },
		SubmitFeedback: {
			screenshot: 'data:image/png;base64,iVBORw0KGgo=',
			note: 'Layout issue',
			path: '/preview/tasks'
		},
		SendChiefMessage: { id: '3c2b495a-63bb-4d47-8977-716753fa71d4', text: 'What changed?' }
	};
	const input = samples[name] ?? null;
	let body =
		name === 'SendChiefMessage'
			? { ...input, agentId: 'cos', itemId: 'cos', kind: 'message', question: null }
			: input;
	if (name === 'OpenAgentChat') body = {...input,kind:'message',question:null};
	if (name === 'SetScope') body = { action: 'set-scope', ...input };
	const issue = authBrief(name);
	try {
		const actual = await fn(name === 'ReadProject' ? { projectId: 'harness-test' } : { ...input });
		return isDeepStrictEqual(actual, { request: { method, path, body } }) ? undefined : issue;
	} catch {
		return issue;
	}
}

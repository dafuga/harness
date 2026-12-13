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

import { expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	resolveFactoryConsumers,
	isWiredApiFactory,
	isWiredFactory
} from '../../src/lib/explorer/readFactoryMetadata';

for (const [name, route, source] of [
	['BackupServerFactory', '/admin/backup/verify', 'backup/BackupServerFactory'],
	['MergesServerFactory', '/sync/landing', 'protocol/areaLandingRoutes'],
	['ModelsServerFactory', '/sync/model-status/route', 'model-status/modelStatusRoutes']
] as const) {
	test(name + ' points to its Tracker caller', () => {
		const sourceFile = new URL(
			'../../../tracker-hub/src/lib/projects-sessions/' + source + '.ts',
			import.meta.url
		);
		const code = readFileSync(sourceFile, 'utf8');
		expect(code).toContain(route);
		expect(code).toMatch(new RegExp(name + '(?:\\.|\\()'));
		expect(isWiredApiFactory(name)).toBe(true);
		expect(resolveFactoryConsumers(name, 'hub-operations')).toContain(route);
	});
}

const ui = 'reports/src/components/projects-sessions/hub-home/';
const hub = 'hub/src/components/accounts-access/login-panel/';
const job = 'tracker-hub/src/lib/projects-sessions/reviews-drafts/';
for (const [name, consumer, file, call, viewModule] of [
	['SignInFactory', 'LoginPanel', hub + 'LoginPanel.svelte', 'signInState', 'signInView'],
	['VaultFactory', 'VaultPage', ui + 'VaultPage.ts', 'projectRequests'],
	[
		'NotificationsFactory',
		'NotificationList',
		ui + 'NotificationList.svelte',
		'summarizeNotifications',
		'notificationsView'
	],
	['DecisionsServerFactory', 'reviewedAsksJob', job + 'reviewedAsksJob.ts', 'planReviewedAsk']
]) {
	test(name + ' is invoked by ' + consumer, () => {
		const code = readFileSync(new URL('../../../' + file, import.meta.url), 'utf8');
		// Components import pure view helpers from a non-factory module (components take props only).
		const module = viewModule ?? name + (name === 'DecisionsServerFactory' ? '.review' : '');
		expect(code).toContain('/' + module + "'");
		expect(code).toContain(call + '(');
		expect(isWiredFactory(name)).toBe(true);
		expect(resolveFactoryConsumers(name, 'hub-operations')).toContain(consumer);
	});
}

test('VaultRequest takes the decision as props and no longer calls VaultFactory', () => {
	const code = readFileSync(
		new URL('../../../' + ui + 'VaultRequest.svelte', import.meta.url),
		'utf8'
	);
	expect(code).not.toMatch(/import[^;]*VaultFactory/);
	expect(code).not.toContain('VaultFactory(');
	expect(code).toContain('decisionReady');
	expect(resolveFactoryConsumers('VaultFactory', 'hub-operations')).not.toContain('VaultRequest');
});

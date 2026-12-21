import assert from 'node:assert/strict';

const hub = 'packages/hub/src/lib/factories/';
const reports = 'packages/reports/src/lib/projects-sessions/hub-home/';
const tracker = 'packages/tracker-hub/src/lib/projects-sessions/';
const request = (path = '/unknown', method = 'GET') =>
	new Request('https://fixture.invalid' + path, { method });
const reply = () => Response.json({ ok: true });
const routes = { status: reply, challenge: reply, google: reply, logout: reply };
type Fixture = (api: Record<string, any>) => unknown;

const fixtures: Record<string, [string, Fixture]> = {
	TasksFactory: [
		hub + 'TasksFactory.ts',
		(m) =>
			assert.deepEqual(m.resolveTaskDetail({ tasks: [], scope: 'all', desktopSplit: true }), {
				visibleTasks: [],
				selectedIndex: -1,
				selectedTask: null
			})
	],
	TimelinesFactory: [
		reports + 'TimelinesFactory.ts',
		(m) => assert.deepEqual(m.timelineScenes({ pages: [{ id: 'Home' }] }), [])
	],
	SignInFactory: [
		hub + 'SignInFactory.ts',
		(m) => assert.deepEqual(m.signInState(null, false), { screen: 'checking' })
	],
	VaultFactory: [
		reports + 'VaultFactory.ts',
		(m) => assert.deepEqual(m.projectRequests([], 0), [])
	],
	NotificationsFactory: [
		reports + 'NotificationsFactory.ts',
		(m) => assert.equal(m.formatMissingSources([]), '')
	],
	SignInServerFactory: [
		hub + 'SignInServerFactory.ts',
		async (m) =>
			assert.deepEqual(
				await (await m.signInServerFactory(routes, {})(request('/api/auth/status'))).json(),
				{ ok: true }
			)
	],
	TasksServerFactory: [
		'packages/hub/src/routes/api/hub-personal/personalApiHandlers.ts',
		async (m) => assert.equal((await m.servePersonal(request('/api/hub-personal'), {})).status, 401)
	],
	DecisionsServerFactory: [
		hub + 'DecisionsServerFactory.ts',
		async (m) =>
			assert.equal(
				(await new m.DecisionsServerFactory({ allowedPeers: [] }).serve({ request: request() }))
					.status,
				404
			)
	],
	ModelsServerFactory: [
		hub + 'ModelsServerFactory.ts',
		async (m) =>
			assert.equal((await new m.ModelsServerFactory({}).serve({ request: request() })).status, 404)
	],
	PlansServerFactory: [
		hub + 'PlansServerFactory.ts',
		(m) => assert.equal(m.documentId.parse('a'.repeat(64)), 'a'.repeat(64))
	],
	ProjectsServerFactory: [
		hub + 'ProjectsServerFactory.ts',
		async (m) =>
			assert.deepEqual(
				await (
					await m.listProjects(
						{ connect: () => ({ api: { listProjects: () => [{ id: 'p' }] } }) },
						{ id: 'me' }
					)
				).json(),
				[{ id: 'p' }]
			)
	],
	PartsServerFactory: [
		hub + 'PartsServerFactory.ts',
		async (m) =>
			assert.equal((await m.readParts({ request: request('/', 'POST') }, 'list')).status, 405)
	],
	NotificationsServerFactory: [
		hub + 'NotificationsServerFactory.ts',
		async (m) => assert.equal((await m.servePush(request('/api/push?bad=1'), {})).status, 404)
	],
	VaultServerFactory: [
		hub + 'VaultServerFactory.ts',
		async (m) => assert.equal((await m.VaultServerFactory({}, 'list', {}, {})).status, 403)
	],
	MergesServerFactory: [
		tracker + 'protocol/MergesServerFactory.ts',
		(m) =>
			assert.throws(() => m.MergesServerFactory({}, '/sync/landing', '{}', 'fixture'), {
				status: 400
			})
	],
	BackupServerFactory: [
		tracker + 'backup/backupVerify.ts',
		(m) => assert.rejects(m.verifyBackupSnapshot('{}'), /unsupported or missing version/)
	]
};
export const sourceFixture = (name: string) =>
	Object.hasOwn(fixtures, name) ? fixtures[name] : undefined;
export async function runSourceFixture(name: string) {
	const fixture = sourceFixture(name);
	if (!fixture) throw Error('No source fixture for ' + name);
	await fixture[1](await import('../../' + fixture[0]));
}

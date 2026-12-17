import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startHubWorker } from './hubWorkerFixture';
import { phaseFiveFixture } from './phaseFiveFixture';

export const repo = 'fixture/disposable';
const admin = 'synthetic-test-admin-for-claims-and-landing';
const peers = {
	alpha: 'synthetic-alpha-claims-and-landing',
	beta: 'synthetic-beta-claims-and-landing'
};
export type Peer = keyof typeof peers;

function disposable(root: string) {
	const git = (...args: string[]) =>
		execFileSync(
			'git',
			[
				'-c',
				'user.name=Fixture',
				'-c',
				'user.email=test@example.invalid',
				'-c',
				'commit.gpgsign=false',
				'-c',
				'core.hooksPath=/dev/null',
				...args
			],
			{ cwd: root, encoding: 'utf8' }
		).trim();
	git('init', '-q', '-b', 'main');
	git('commit', '-qm', 'base', '--allow-empty');
	const base = git('rev-parse', 'HEAD');
	function check(peer: Peer) {
		writeFileSync(join(root, 'file'), peer);
		git('add', 'file');
		const tree = git('write-tree');
		const head = git('commit-tree', tree, '-p', base, '-m', peer);
		if (git('rev-parse', head + '^') !== base || git('rev-parse', head + '^{tree}') !== tree)
			throw new Error('MOCK check failed');
		return { base, head, tree, mode: 'focused', checkCount: 1 };
	}
	return { check, read: () => git('rev-parse', 'main'), remotes: () => git('remote') };
}

export async function areaLandingFixture(options: { mock: true }) {
	phaseFiveFixture(options);
	const root = mkdtempSync(join(tmpdir(), 'tracker-landing-'));
	const cleanup = () => rmSync(root, { force: true, recursive: true });
	const start = () =>
		startHubWorker({
			persistPath: join(root, 'hub'),
			importToken: admin,
			nodeSecrets: {
				TRACKER_NODE_SECRET_ALPHA: peers.alpha,
				TRACKER_NODE_SECRET_BETA: peers.beta,
				TRACKER_JOBS_NODE: 'alpha'
			}
		});
	try {
		const git = disposable(root);
		let hub = await start();
		let clock = 0;
		function send(node: Peer, path: string, data: unknown) {
			return hub.send({
				node,
				secret: peers[node],
				method: 'POST',
				path,
				text: JSON.stringify(data)
			});
		}
		function push(node: Peer, item_id: string, fields: Record<string, unknown>) {
			const hlc = '001700000000000-' + String(++clock).padStart(6, '0') + '-' + node;
			return send(node, '/sync/push', { node, ops: [{ node, item_id, fields, op_id: hlc, hlc }] });
		}
		function owner(job: string, owner: string, generation = 0) {
			return hub.fetch('/admin/job-owner', {
				method: 'POST',
				headers: { authorization: 'Bearer ' + admin },
				body: JSON.stringify({ job, owner, generation })
			});
		}
		return {
			git,
			send,
			push,
			owner,
			worker: () => hub,
			async restart() {
				await hub.stop();
				hub = await start();
			},
			async stop() {
				try {
					await hub.stop();
				} finally {
					cleanup();
				}
			}
		};
	} catch (error) {
		cleanup();
		throw error;
	}
}

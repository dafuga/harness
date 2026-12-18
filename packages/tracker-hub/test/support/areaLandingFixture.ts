import process from 'node:process';
import type { Peer } from './areaLandingFixture.types';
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

function disposable(root: string) {
	const date = '2024-01-01T00:00:00Z';
	const env = {
		PATH: process.env.PATH,
		HOME: root,
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_ALLOW_PROTOCOL: '',
		GIT_COMMITTER_DATE: date,
		GIT_AUTHOR_DATE: date
	};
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
			{ cwd: root, env, encoding: 'utf8' }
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
	const start = () => startFixture(root);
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
		function manage(path: string, data: unknown) {
			return hub.fetch(path, {
				method: 'POST',
				headers: { authorization: 'Bearer ' + admin },
				body: JSON.stringify(data)
			});
		}
		return {
			git,
			send,
			push,
			worker: () => hub,
			owner: (job: string, owner: string, generation = 0) =>
				manage('/admin/job-owner', { job, owner, generation }),
			revoke: (node: Peer) => manage('/admin/revoke', { node }),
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

function startFixture(root: string) {
	return startHubWorker({
		dbId: 'mock-coordination',
		persistPath: join(root, 'hub'),
		importToken: admin,
		nodeSecrets: {
			TRACKER_NODE_SECRET_ALPHA: peers.alpha,
			TRACKER_NODE_SECRET_BETA: peers.beta,
			TRACKER_JOBS_NODE: 'alpha'
		}
	});
}

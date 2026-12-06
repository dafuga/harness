import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerAdapterSourceRepository } from '../../../src/repositories/projects-sessions/TrackerAdapterSourceRepository';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { trackerHostEffectsSchema } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostEffectsSchema';
import { withTempDir } from '../../support/temporary';
import { measureWorkload } from '../../support/measureWorkload';

const now = () => 1_800_000_000_000;
const node = 'daniel-primary-mbp';
const adapterId = 'github:dafuga/buildflexity';
const signal = new AbortController().signal;

test('polls existing GitHub sources only for the designated owner with the isolated CLI profile', () =>
	measureWorkload('service.projects-sessions-tracker-adapter-poll', 'designated-host-poller', () =>
		withTempDir('hnt-adapter-', proveDesignatedPoll)
	));

async function proveDesignatedPoll(root: string) {
	const executable = join(root, 'github');
	const configDirectory = join(root, 'account');
	const events = join(root, 'github.ndjson');
	mkdirSync(configDirectory, { mode: 0o700 });
	writeFileSync(executable, `#!${process.execPath}\n${githubFixture}`, { mode: 0o700 });
	writeFileSync(events, '');
	const database = new DatabaseSync(':memory:');
	const runtime = new TrackerNativeRuntimeService(database, {
		node,
		role: 'hub',
		now,
		hostEffects: {
			adapter: {
				github: { executable, configDirectory },
				followUp: {
					target: 'dafuga/buildflexity',
					author: 'AndriyParik',
					additionalAuthors: ['second-tester'],
					titlePrefix: 'BuildFlexity',
					issueInstructions: 'Use the normal release gate.',
					instructions: 'Tester owns acceptance for #{issue}.'
				},
				leaseFile: join(root, 'adapter-runner.lock')
			}
		}
	});
	vi.stubEnv('GH_TOKEN', 'synthetic unrelated token');
	try {
		seedSource(database);
		await runtime.adapter!.tick(signal);
		expect(readFileSync(events, 'utf8')).toBe('');
		database.prepare('UPDATE adapter_runner SET node = ?').run(node);
		await runtime.adapter!.tick(signal);
		await runtime.adapter!.tick(signal);
		await verifyPolledSource(runtime, { events, configDirectory });
		await verifyCommentPreview(runtime);
		verifyGithubAppLogins(executable, configDirectory);
	} finally {
		vi.unstubAllEnvs();
		database.close();
	}
}

function seedSource(database: DatabaseSync) {
	new TrackerAdapterSourceRepository(database).initialize();
	database.exec("INSERT INTO adapter_runner VALUES (1, 'another-node')");
	const config = {
		type: 'github',
		target: 'dafuga/buildflexity',
		kind: 'task',
		agent: 'fixture',
		project: 'buildflexity',
		auto_launch: 'never',
		include_labels: [],
		exclude_labels: [],
		computer: 'auto'
	};
	database
		.prepare('INSERT INTO adapter_sources (id, config, enabled_at, cursor) VALUES (?, ?, ?, ?)')
		.run(adapterId, JSON.stringify(config), now() - 30_000, now() - 20_000);
}

async function verifyPolledSource(
	runtime: TrackerNativeRuntimeService,
	{ events, configDirectory }: { events: string; configDirectory: string }
) {
	expect(
		runtime.store.database.prepare('SELECT cursor,last_run,last_error FROM adapter_sources').get()
	).toEqual({ cursor: now(), last_run: now(), last_error: null });
	const listed = await runtime.items.handle(new Request('http://tracker-fixture.invalid/items'));
	expect(await listed.json()).toMatchObject([
		{
			title: 'BuildFlexity #17: Fixture issue',
			priority: 'urgent',
			adapter_instructions: expect.stringContaining('Keep this issue open for Andriy')
		}
	]);
	const requests = readFileSync(events, 'utf8')
		.trim()
		.split('\n')
		.map((line) => JSON.parse(line));
	expect(requests.map(({ argv }) => argv.at(-1))).toEqual([
		expect.stringContaining('repos/dafuga/buildflexity/issues?state=all'),
		'repos/dafuga/buildflexity/issues/17/timeline?per_page=100',
		expect.stringContaining('repos/dafuga/buildflexity/issues/comments?since='),
		'repos/dafuga/buildflexity/issues?state=open&labels=tracked&per_page=100'
	]);
	for (const { argv, profile, token } of requests) {
		expect(argv.slice(0, 5)).toEqual(['api', '--hostname', 'github.com', '--method', 'GET']);
		expect(profile).toMatch(/\/account$/);
		expect(profile.endsWith(configDirectory)).toBe(true);
		expect(token).toBe(false);
	}
}

function verifyGithubAppLogins(executable: string, configDirectory: string) {
	const result = trackerHostEffectsSchema.safeParse({
		mode: 'active',
		checkpoint: 'fixture',
		adapter: {
			github: { executable, configDirectory },
			followUp: {
				target: 'dafuga/buildflexity',
				author: 'AndriyParik',
				additionalAuthors: ['app/buildflexity-qa-bot', 'other-app[bot]'],
				titlePrefix: 'BuildFlexity',
				issueInstructions: 'Use the normal release gate.',
				instructions: 'Tester owns acceptance for #{issue}.'
			}
		}
	});
	expect(result.success).toBe(true);
}

async function verifyCommentPreview(runtime: TrackerNativeRuntimeService) {
	const seq = runtime.store.maxSeq();
	const result = await runtime.adapter?.poll(adapterId, { backfillComments: true, dryRun: true });
	expect(result).toMatchObject({
		actions: [
			{
				action: 'create',
				external_id: 'comment:199',
				url: 'https://github.com/dafuga/buildflexity/issues/17#issuecomment-199',
				auto_launch: false,
				priority: 'urgent'
			}
		]
	});
	expect(runtime.store.maxSeq()).toBe(seq);
}

const githubFixture = `
const { appendFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const argv = process.argv.slice(2);
const query = argv.at(-1);
appendFileSync(join(dirname(process.argv[1]), 'github.ndjson'),
  JSON.stringify({ argv, profile: process.env.GH_CONFIG_DIR, token: Boolean(process.env.GH_TOKEN) }) + '\\n');
const issue = {
	id: 100, number: 17, title: 'Fixture issue', state: 'open', labels: [],
	created_at: new Date(1799999980000).toISOString(),
	updated_at: new Date(1799999980000).toISOString(),
	user: { login: 'buildflexity-qa-bot[bot]' }
};
if (query.includes('/comments')) {
	process.stdout.write(JSON.stringify([[{
		id: 199, issue_url: 'https://api.github.com/repos/dafuga/buildflexity/issues/17',
		created_at: new Date(1799999900000).toISOString(),
		body: 'Correction: retry is unavailable', user: { type: 'User', login: 'second-tester' }
	}]]));
} else if (query.includes('/timeline') || query.includes('labels=tracked')) {
	process.stdout.write('[[]]');
} else if (query.endsWith('/issues/17')) {
	process.stdout.write(JSON.stringify(issue));
} else {
	process.stdout.write(JSON.stringify([[issue]]));
}
`;

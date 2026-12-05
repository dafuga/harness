import { writeFileSync } from 'node:fs';
import type * as os from 'node:os';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { partCommand } from '../../../src/commands/development-tooling/build-command/judge-host/handOverPart';
import {
	computerName,
	judgeAway,
	judgeCapture
} from '../../../src/commands/development-tooling/build-command/judge-host/judgePlace';
import { prepareScript } from '../../../src/commands/development-tooling/build-command/judge-host/judgeScripts';
import { capturedWords } from '../../../src/commands/development-tooling/build-command/part-tester/partReport';
import { createTempDirectory } from '../../support/temporary';
import { elsewhere, judgingHost, judgingProject, recordingSsh } from './judgeHostFixture';

const computer = vi.hoisted(() => ({ name: '' }));
vi.mock('node:os', async (original) => ({
	...(await original<typeof os>()),
	hostname: () => computer.name
}));

let root: string;
const real = () => ({ HOME: root, PATH: process.env.PATH });

beforeEach(async () => {
	root = await createTempDirectory('judge-host-');
	writeFileSync(join(root, 'nuc.conf'), 'Host dcnuc3\n');
	judgingProject(root);
	computer.name = `${elsewhere}.home`;
});
afterEach(async () => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	await rm(root, { recursive: true, force: true });
});

describe('where pictures are judged', () => {
	test('on the judging host, and for a project naming none, they are judged here', async () => {
		computer.name = judgingHost;
		expect(judgeAway(root, real())).toBeUndefined();
		computer.name = elsewhere;
		await rm(join(root, 'harness.build.json'));
		expect(judgeAway(root, real())).toBeUndefined();
	});

	test('a real run started off dcnuc3 hands judging to dcnuc3 over SSH, as the harness user', async () => {
		const ssh = recordingSsh(root);
		vi.stubEnv('PATH', ssh.path);
		const away = judgeAway(root, real())!;
		expect(away).toMatchObject({ host: judgingHost, from: elsewhere });
		await away.link.run('echo judged', Buffer.alloc(0), 30_000);
		const asked = ssh.asked().split('\n');
		expect(asked.slice(0, 2)).toEqual(['-F', join(root, 'nuc.conf')]);
		expect(asked).toContain(judgingHost);
		expect(ssh.asked()).toContain("sudo -u 'harness' -H bash -c 'echo judged'");
		expect(away.link.push.repository).toBe('dcnuc3:/srv/judge/repo.git');
		expect(away.link.push.args).toEqual(['--receive-pack=sudo -u harness -H git-receive-pack']);
		expect(prepareScript(away.link)).toContain("'/srv/harness/.git/objects'");
		// The login folder of the connection is not the judging account's to read.
		expect(prepareScript(away.link).split('\n')[1]).toBe('cd /');
	});

	test('a computer with no way to dcnuc3 judges nothing itself', () => {
		judgingProject(root, '~/missing.conf');
		expect(() => judgeAway(root, real())).toThrow(
			/judged only on dcnuc3, and this computer has no way there: .*missing\.conf is missing/
		);
	});

	test('work handed to a computer that is not the judging host is refused, never passed on', () => {
		const handed = { ...real(), HARNESS_JUDGE_HANDED_FROM: 'Mac' };
		expect(() => judgeAway(root, handed)).toThrow(
			'Judging was handed to dcnuc3, but this computer is build-mac.'
		);
	});
});

describe('MOCK judging', () => {
	test('a MOCK run stays on its computer and opens no connection', () => {
		const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
		expect(judgeAway(root, { ...real(), HARNESS_BUILD_MOCK: '1' })).toBeUndefined();
		expect(judgeAway(root, { ...real(), HARNESS_BUILD_MOCK_RUNNER: '1' })).toBeUndefined();
		expect(said.mock.calls[0][0]).toBe(
			'MOCK: judging stays on build-mac; a real run hands it to dcnuc3.\n'
		);
	});

	test('only a MOCK run may answer to another name or use a stand-in host', () => {
		const pretend = { HARNESS_JUDGE_MOCK_COMPUTER: judgingHost, HARNESS_JUDGE_MOCK_HOST: root };
		expect(computerName(pretend)).toBe(elsewhere);
		expect(judgeAway(root, { ...real(), ...pretend })?.link.folder).toBe('/srv/judge');
		expect(judgeCapture({ ...pretend, HARNESS_BUILD_MOCK: '1' })).toEqual({
			computer: judgingHost,
			mock: true
		});
	});

	test('production refuses the MOCK switches', () => {
		const mock = { HARNESS_BUILD_MOCK: '1', HARNESS_JUDGE_MOCK_HOST: root };
		for (const named of ['NODE_ENV', 'HARNESS_ENVIRONMENT', 'HARNESS_HUB_ENV'])
			expect(() => judgeAway(root, { ...real(), ...mock, [named]: 'production' })).toThrow(
				`MOCK mode is refused in production (${named} is production).`
			);
	});
});

describe('the handed-over check', () => {
	test('carries the rows, hash and eye reviewer; its own test and local folders stay behind', () => {
		const command = partCommand(
			'entry.ts',
			{
				...{ part: "Item's row", target: 'a.svelte', rows: join(root, 'plan/part-rows.json') },
				...{ hash: 'abc', 'eye-model': 'claude-sonnet-5-5:high', test: 'a.test.ts' },
				...{ out: '/Users/someone/out', libs: '/opt/libs', uses: ['b.svelte', 'c.svelte'] }
			},
			root
		);
		expect(command).toContain(`--part 'Item'\\''s row' --target 'a.svelte'`);
		expect(command).toContain("--rows 'plan/part-rows.json' --hash 'abc'");
		expect(command).toContain("--uses 'b.svelte' --uses 'c.svelte'");
		expect(command).toContain('--out "$run/result/out" ${LD_LIBRARY_PATH:+--libs');
		expect(command).not.toMatch(/a\.test\.ts|someone|\/opt\/libs/);
	});

	test('a handed-over judgement says where it was captured; one made here says nothing', () => {
		expect(capturedWords({ captured: { computer: judgingHost } })).toBe('');
		expect(capturedWords({ captured: { computer: judgingHost, from: 'Mac' } })).toBe(
			' (captured on dcnuc3, handed over from Mac)'
		);
	});
});

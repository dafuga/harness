import { spawn } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerCosSupervisorService } from '../../../src/services/projects-sessions/TrackerCosSupervisorService';
import { planCosRestart } from '../../../src/services/projects-sessions/tracker-cos-supervisor/planCosRestart';
import { cosLaunchAgentPlist } from '../../../src/services/projects-sessions/tracker-cos-supervisor/cosLaunchAgentPlist';
import { cosSupervisorDefaults } from '../../../src/services/projects-sessions/tracker-cos-supervisor/cosSupervisorOptions';
import { cosFixture, minute, tmux } from '../../support/trackerCosFixture';
import { withTempRepo } from '../../support/temporary';

const signal = new AbortController().signal;
const flag = (args: string[], name: string) => args[args.indexOf(name) + 1];

function claudePid(home: string): number {
	const sessions = join(home, '.claude', 'sessions');
	const live = readdirSync(sessions)
		.map((name) => Number.parseInt(name, 10))
		.filter((pid) => {
			try {
				return process.kill(pid, 0);
			} catch {
				return false;
			}
		});
	expect(live).toHaveLength(1);
	return live[0];
}

test.skipIf(!tmux)(
	'a killed Chief of Staff is recreated and resumes its latest conversation',
	{ timeout: 60_000 },
	() =>
		withTempRepo(async ({ root }) => {
			const fixture = cosFixture(root);
			const { options, home, launches } = fixture;
			const supervisor = new TrackerCosSupervisorService(options);
			const kill = async () => {
				fixture.advance(20 * minute);
				const pid = claudePid(home);
				process.kill(pid, 'SIGKILL');
				await expect.poll(() => isAlive(pid)).toBe(false);
				return supervisor.tick(signal);
			};
			try {
				expect(await supervisor.tick(signal)).toMatchObject({ status: 'restarted', mode: 'fresh' });
				expectUnattendedLaunch(launches()[0], options);

				// The self-clear keeps the process but starts a new conversation.
				const cleared = '5d1f0000-0000-4000-8000-000000000002';
				const pid = claudePid(home);
				const registry = join(home, '.claude', 'sessions', pid + '.json');
				const entry = JSON.parse(readFileSync(registry, 'utf8'));
				writeFileSync(registry, JSON.stringify({ ...entry, sessionId: cleared }));
				writeFileSync(join(home, '.claude', 'projects', 'chief', cleared + '.jsonl'), '{}\n');
				expect(await supervisor.tick(signal)).toMatchObject({
					status: 'alive',
					sessionId: cleared
				});
				expect(launches()).toHaveLength(1);

				expect(await kill()).toMatchObject({ status: 'restarted', mode: 'resume' });
				expect(flag(launches()[1].args, '--resume')).toBe(cleared);
				expect(launches()[1].args.at(-1)).toContain('restarted automatically');
				expect(launches()[1].args.at(-1)).toContain('22:00');
				expect(fixture.trackerCalls().at(-1)).toMatch(/^note wgv8gr1234 .*resumed.*5d1f0000/);

				// The whole tmux session disappearing is recovered the same way.
				fixture.advance(20 * minute);
				fixture.tmux('kill-session', '-t', '=cos');
				expect(await supervisor.tick(signal)).toMatchObject({
					status: 'restarted',
					mode: 'resume'
				});
				expect(await supervisor.tick(signal)).toMatchObject({ status: 'alive' });

				writeFileSync(join(home, 'refuse-resume'), '');
				expect(await kill()).toMatchObject({ status: 'restarted', mode: 'fresh' });
				const [refused, fallback] = launches().slice(-2);
				expect(refused.args).toContain('--resume');
				expect(fallback.args).not.toContain('--resume');
				expect(fallback.args.at(-1)).toContain('Fresh Chief of Staff after a crash');
			} finally {
				fixture.stop();
			}
		})
);

test.skipIf(!tmux)(
	'it never starts a second Chief of Staff and respects the pause file',
	{ timeout: 30_000 },
	() =>
		withTempRepo(async ({ root }) => {
			const fixture = cosFixture(root);
			const { options, home, launches } = fixture;
			const supervisor = new TrackerCosSupervisorService(options);
			const byHand = spawn(
				options.claude,
				['--remote-control', options.name, '--session-id', 'hand-opened'],
				{ cwd: options.directory, env: { ...process.env, HOME: home }, stdio: 'ignore' }
			);
			try {
				await expect.poll(() => launches().length).toBe(1);
				expect(await supervisor.tick(signal)).toMatchObject({ status: 'elsewhere' });
				byHand.kill('SIGKILL');
				await expect.poll(() => isAlive(byHand.pid!)).toBe(false);
				supervisor.pause();
				expect(await supervisor.tick(signal)).toMatchObject({ status: 'paused' });
				expect(await supervisor.inspect(signal)).toMatchObject({ alive: false, paused: true });
				expect(launches()).toHaveLength(1);
				expect(() => fixture.tmux('has-session', '-t', '=cos')).toThrow();
			} finally {
				byHand.kill('SIGKILL');
				fixture.stop();
			}
		})
);

function expectUnattendedLaunch(
	{ args, cwd }: { args: string[]; cwd: string },
	{ directory, name }: { directory: string; name: string }
) {
	expect(cwd).toBe(directory);
	expect(args).toContain('--dangerously-skip-permissions');
	expect(flag(args, '--remote-control')).toBe(name);
	expect(flag(args, '--model')).toBe('claude-opus-5-5');
	expect(flag(args, '--effort')).toBe('high');
	const settings = JSON.parse(flag(args, '--settings'));
	expect(Number(settings.env.CLAUDE_CODE_RESUME_TOKEN_THRESHOLD)).toBeGreaterThan(1e8);
	expect(args.at(-1)).toContain('HANDOFF.md');
}

function isAlive(pid: number) {
	try {
		return process.kill(pid, 0);
	} catch {
		return false;
	}
}

test('a crash loop backs off, stops resuming a bad conversation and alerts once', () => {
	const now = 10_000_000;
	const healthy = { failures: 0, retryAt: 0, mode: 'resume' as const, startedAt: 0 };
	expect(planCosRestart(healthy, { now, resumable: true })).toEqual({
		action: 'start',
		mode: 'resume',
		failures: 1,
		retryAt: now,
		alert: false
	});
	expect(planCosRestart({ failures: 0, retryAt: 0 }, { now, resumable: false })).toMatchObject({
		mode: 'fresh'
	});
	const quick = { startedAt: now - minute, mode: 'resume' as const, failures: 1, retryAt: now };
	expect(planCosRestart(quick, { now, resumable: true })).toMatchObject({
		mode: 'fresh',
		failures: 2,
		retryAt: now + 2 * minute,
		alert: false
	});
	expect(planCosRestart({ ...quick, retryAt: now + 1 }, { now, resumable: true })).toEqual({
		action: 'wait'
	});
	const third = { ...quick, failures: 3, mode: 'fresh' as const };
	expect(planCosRestart(third, { now, resumable: true })).toMatchObject({
		failures: 4,
		alert: true
	});
	expect(planCosRestart({ ...third, failures: 12 }, { now, resumable: true })).toMatchObject({
		retryAt: now + 15 * minute,
		alert: false
	});
});

test('only the real cos session is ever told to act as Chief of Staff', () => {
	expect(cosSupervisorDefaults({}, '/Users/x', () => false)).toMatchObject({
		model: 'claude-opus-5-6',
		effort: 'medium'
	});
	const prompts = (input: Parameters<typeof cosSupervisorDefaults>[0]) =>
		cosSupervisorDefaults(input, '/Users/x', () => false).prompts;
	expect(prompts({}).fresh).toContain('chief-of-staff skill');
	expect(prompts({ model: 'claude-haiku-5-5', item: 'wgv8gr' }).resume).toContain('HANDOFF.md');
	const drills = [
		{ session: 'cosdrill' },
		{ name: 'Drill' },
		{ directory: '/tmp/drill' },
		{ 'tmux-socket': 'drill' }
	];
	for (const drill of drills)
		for (const prompt of Object.values(prompts(drill))) {
			expect(prompt).toContain('test session');
			expect(prompt).not.toMatch(/HANDOFF|skill start|status update/);
		}
	expect(prompts({ session: 'cosdrill', 'start-prompt': 'a', 'resume-prompt': 'b' })).toEqual({
		fresh: 'a',
		resume: 'b'
	});
});

test('the LaunchAgent checks every minute and leaves the session it starts running', () => {
	const plist = cosLaunchAgentPlist({
		program: ['/bin/harness', 'tracker', 'cos-supervise', '--directory', '/Users/x/a & b'],
		log: '/Users/x/cos.log'
	});
	expect(plist).toContain('<string>local.harness.cos-supervisor</string>');
	expect(plist).toContain('<key>StartInterval</key>\n\t<integer>60</integer>');
	expect(plist).toContain('<key>RunAtLoad</key>\n\t<true/>');
	expect(plist).toContain('<key>AbandonProcessGroup</key>\n\t<true/>');
	expect(plist).toContain('<string>/Users/x/a &amp; b</string>');
	expect(plist).toContain('<key>LANG</key>');
	expect(plist).not.toContain('StartCalendarInterval');
});

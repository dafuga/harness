import { expect, test, vi } from 'vitest';
import { antigravityModelPolicy } from '../../support/trackerGeminiModelFixture';
import { withTempDir } from '../../support/temporary';

const at = Date.parse('2026-12-04T13:00:00Z');
const opusRule =
	'## ALL NEW WORK = ANTIGRAVITY OPUS (Daniel 4 Dec 2026 17:3x Europe/Lisbon; overrides every section below)';
const agy = (name: string, effort: string) => ({
	rung: { cli: 'gemini', model: `antigravity-claude-${name}-5-5`, effort }
});

function withPolicy(
	heading: string,
	check: (fixture: ReturnType<typeof antigravityModelPolicy>) => void
) {
	return withTempDir('hnt-antigravity-', (root) => {
		vi.stubEnv('HOME', root);
		const fixture = antigravityModelPolicy(root, heading, at);
		try {
			check(fixture);
		} finally {
			vi.unstubAllEnvs();
			fixture.database.close();
		}
	});
}

test('Antigravity Opus precedes Codex, Claude and Gemini in that order', () =>
	withPolicy('## DEFAULT = ANTIGRAVITY CLAUDE AND GPT', ({ models, runtime, item, publish }) => {
		const pick = (fields = {}) => models.pickModel({ ...item, ...fields }, runtime.store.node);
		publish('gemini', 0);
		publish('antigravity-claude-gpt', 70);
		expect(pick()).toMatchObject(agy('opus', 'medium'));
		publish('antigravity-claude-gpt', 0);
		publish('gemini', 90);
		expect(pick()).toMatchObject({ rung: { cli: 'codex', id: 'sol' } });
		runtime.store.writeMeta({ autolaunch_quota_codex: 'held' });
		expect(pick()).toMatchObject({ rung: { cli: 'claude', id: 'sonnet' } });
		expect(pick({ task_type: 'design' })).toMatchObject({ rung: { cli: 'claude', id: 'opus' } });
		runtime.store.writeMeta({ autolaunch_quota_claude: 'held' });
		expect(pick()).toMatchObject({ rung: { cli: 'gemini', model: 'gemini-4-neon' } });
	}));

test('every task type but module builds and computer use runs Opus on Antigravity', () =>
	withPolicy(opusRule, ({ models, runtime, item, publish }) => {
		const pick = (fields = {}) => models.pickModel({ ...item, ...fields }, runtime.store.node);
		publish('antigravity-claude-gpt', 70);
		expect(pick({ task_type: 'simple' })).toMatchObject(agy('opus', 'low'));
		expect(pick({ task_type: 'design' })).toMatchObject(agy('opus', 'medium'));
		for (const task_type of ['hard', 'coordinator', 'deploy'])
			expect(pick({ task_type })).toMatchObject(agy('opus', 'high'));
		expect(pick({ task_type: 'module-job' })).toMatchObject({
			rung: { cli: 'claude', id: 'haiku' }
		});
		expect(pick({ task_type: 'computer-use' })).toMatchObject({
			rung: { cli: 'codex', id: 'terra' }
		});
		expect(pick({ title: 'Chief of Staff: morning triage' })).toMatchObject({
			rung: { cli: 'claude' }
		});
	}));

test('pinned Claude, Codex and Gemini launches move to Antigravity; explicit other models stay', () =>
	withPolicy(opusRule, ({ models, runtime, item, publish }) => {
		const pin = (model: string, explicit = false) =>
			models.pickModel(
				{ ...item, model, ...(explicit ? { explicit_model: model } : {}) },
				runtime.store.node
			);
		publish('antigravity-claude-gpt', 70);
		expect(pin('claude-sonnet-5-5:medium')).toMatchObject(agy('sonnet', 'medium'));
		expect(pin('claude-sonnet-5-5:high')).toMatchObject(agy('opus', 'medium'));
		expect(pin('claude-opus-5-5:high', true)).toMatchObject(agy('opus', 'high'));
		expect(pin('gpt-6.2-sol:high')).toMatchObject(agy('opus', 'medium'));
		expect(pin('gemini-4-neon:medium')).toMatchObject(agy('opus', 'medium'));
		expect(pin('gpt-6.2-sol:high', true)).toMatchObject({ rung: { cli: 'codex', effort: 'high' } });
		expect(pin('claude-fable-5-2:high', true)).toMatchObject({
			rung: { cli: 'claude', id: 'fable' }
		});
		const earlier = { cli: 'claude', model: 'claude-sonnet-5-5', effort: 'medium' };
		const due = { ...item, model: 'claude-sonnet-5-5:medium', launch: { source: 'due' } };
		expect(models.redirectPick(due as never, earlier)).toMatchObject(agy('sonnet', 'medium'));
		publish('antigravity-claude-gpt', 0);
		expect(pin('claude-sonnet-5-5:medium')).toMatchObject({
			rung: { cli: 'codex', id: 'sol', effort: 'medium' }
		});
		expect(pin('claude-sonnet-5-5:medium', true)).toMatchObject({
			rung: { cli: 'claude', id: 'sonnet' }
		});
		runtime.store.writeMeta({ autolaunch_quota_codex: 'held' });
		expect(pin('claude-sonnet-5-5:medium')).toMatchObject({
			rung: { cli: 'claude', id: 'sonnet' }
		});
	}));

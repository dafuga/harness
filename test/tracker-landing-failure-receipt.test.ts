import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { runLandingCheck } from '../src/commands/projects-sessions/tracker-command/trackerLandingCheck';
import {
	RETIRED_LANDING_GATE_CHECK,
	LandingCheckFailure,
	candidateLandingGate,
	landingFailurePrerequisite
} from '../src/commands/projects-sessions/tracker-command/trackerLandingFailure';
import { trackerLandPull } from '../src/commands/projects-sessions/tracker-command/trackerLandPull';
import { landingGitFixture, landingQueueFixture } from './support/trackerLandingAuthority';
import type { LandingRequest } from '../src/services/projects-sessions/tracker-hub-sync/trackerLandingQueue.types';

const base = '1'.repeat(40),
	head = '2'.repeat(40),
	runnerRevision = 'a'.repeat(40),
	id = 'fixture123',
	pr = 3269,
	repo = 'fixture/project';
const signal = new AbortController().signal;

function staleRunner() {
	const calls: string[] = [];
	return {
		calls,
		runner: {
			signal: new AbortController().signal,
			cancel: async () => {},
			command: async (_bin: string, args: string[]) =>
				args[0] === 'show'
					? JSON.stringify({ scripts: { check: 'bun src/cli/index.ts test units' } })
					: '5'.repeat(40),
			tryCommand: async (bin: string, args: string[]) => {
				calls.push(`${bin} ${args[0]}`);
				return { ok: true as const, stdout: '' };
			}
		}
	};
}

test('candidate gate classification names units, retired shared-checks and unknown', () => {
	expect(candidateLandingGate('bun src/cli/index.ts test units', true)).toBe('units');
	expect(candidateLandingGate('bun src/cli/index.ts test units', false)).toBe('unknown');
	expect(candidateLandingGate(RETIRED_LANDING_GATE_CHECK, true)).toBe('shared-checks');
	expect(candidateLandingGate('vitest', true)).toBe('unknown');
	expect(candidateLandingGate(undefined, true)).toBe('unknown');
	expect(landingFailurePrerequisite('runner reported retired tzd4cw prerequisite', 'gate')).toBe(
		'tzd4cw'
	);
	expect(landingFailurePrerequisite('no ref here', 'candidate-gate')).toBe('candidate-gate');
});

test('simulated stale runner fails gate compatibility before dispatch with a structured receipt', async () => {
	const { runner, calls } = staleRunner();
	const failure = await runLandingCheck(
		runner,
		{ id, head, base },
		{ expectedCheck: RETIRED_LANDING_GATE_CHECK, runnerRevision }
	).catch((error: unknown) => error as LandingCheckFailure);
	expect(failure).toBeInstanceOf(LandingCheckFailure);
	const checkFailure = failure as LandingCheckFailure;
	expect(checkFailure).toMatchObject({
		head,
		base,
		runnerRevision,
		prerequisite: 'candidate-gate'
	});
	expect(checkFailure.message).toContain('Landing gate incompatible');
	expect(checkFailure.message).toContain('bun src/cli/index.ts test units');
	expect(checkFailure.message).toContain(RETIRED_LANDING_GATE_CHECK);
	expect(calls.some((call) => call.startsWith('bun '))).toBe(false);
});

function failureFixture() {
	const fixture = landingQueueFixture(id, 'hub');
	fixture.store.appendLocal({
		itemId: 'tzd4cw9999',
		fields: { title: 'retired prerequisite', status: 'ignored', owner: 'Chief of Staff' }
	});
	const request = {
		action: 'record-failure' as const,
		ticket: randomUUID(),
		id,
		pr,
		repo,
		base,
		head,
		runnerRevision,
		prerequisite: 'tzd4cw',
		detail: 'retired tzd4cw prerequisite reported by stale runner'
	};
	return { ...fixture, request };
}

const landingFailureNotes = (store: ReturnType<typeof landingQueueFixture>['store']) =>
	store.database
		.prepare(
			"SELECT text FROM item_notes WHERE item_id = ? AND text LIKE '%watchdog landing-failure:%' ORDER BY rowid"
		)
		.all(id) as { text: string }[];

test('first terminal failure records host, runner revision, candidate, prerequisite and owner, then pages Chief of Staff once', () => {
	const { port, store, request } = failureFixture();
	const decision = port(request, 'dcnuc3');
	expect(decision.allowed).toBe(true);
	expect(decision.failure).toMatchObject({
		repo,
		pr,
		head,
		base,
		host: 'dcnuc3',
		runnerRevision,
		prerequisite: 'tzd4cw',
		prerequisiteStatus: 'ignored',
		owner: 'Chief of Staff',
		itemId: id
	});
	const notes = landingFailureNotes(store);
	expect(notes).toHaveLength(1);
	expect(notes[0].text).toContain('dcnuc3');
	expect(notes[0].text).toContain(runnerRevision.slice(0, 12));
	expect(notes[0].text).toContain(head.slice(0, 12));
	expect(notes[0].text).toContain('tzd4cw is ignored and not a live prerequisite');
	expect(notes[0].text).toContain('Owner: Chief of Staff');
	// Repeat of the same terminal failure does not page again.
	expect(port(request, 'dcnuc3').allowed).toBe(true);
	expect(landingFailureNotes(store)).toHaveLength(1);
});

test('failure receipt and alert stay actionable after the run exits into a blocked PR wait', () => {
	const { port, store, request } = failureFixture();
	port(request, 'dcnuc3');
	store.appendLocal({
		itemId: id,
		fields: { status: 'blocked', blocked_reason: 'waiting on fixture456 for PR review' }
	});
	const lookup = port({ ...request, action: 'lookup-failure', ticket: randomUUID() }, 'dcnuc3');
	expect(lookup.failure).toMatchObject({
		head,
		host: 'dcnuc3',
		runnerRevision,
		prerequisite: 'tzd4cw',
		owner: 'Chief of Staff'
	});
	expect(landingFailureNotes(store)).toHaveLength(1);
});

test('a candidate with a failure receipt cannot bypass the landing queue', () => {
	const { port, request } = failureFixture();
	const ticket = randomUUID();
	expect(port({ ...request, ticket, action: 'wait' }, 'dcnuc3').allowed).toBe(true);
	port(request, 'dcnuc3');
	const refused = port({ ...request, ticket, action: 'authorize' }, 'dcnuc3');
	expect(refused.allowed).toBe(false);
	expect(refused.reason).toContain('terminal check failure');
	expect(refused.reason).toContain('tzd4cw');
	expect(refused.reason).toContain('Chief of Staff');
	// A different candidate head is not blocked by this failure.
	const otherHead = '9'.repeat(40);
	expect(port({ ...request, ticket, action: 'authorize', head: otherHead }, 'dcnuc3').allowed).toBe(
		true
	);
});

test('trackerLandPull records the failure receipt and never merges a terminally failed candidate', async () => {
	const { port } = landingQueueFixture(id, 'hub');
	const git = landingGitFixture(
		{ repo, base, head, squash: '3'.repeat(40), tree: '4'.repeat(40) },
		{ headSha: head }
	);
	const queue = async (req: LandingRequest) => port(req, 'dcnuc3');
	git.check.mockRejectedValueOnce(
		new LandingCheckFailure({
			head,
			base,
			runnerRevision,
			prerequisite: 'tzd4cw',
			detail: 'retired tzd4cw prerequisite reported by stale runner'
		})
	);
	await expect(trackerLandPull({ id, pr }, queue, git, signal)).rejects.toBeInstanceOf(
		LandingCheckFailure
	);
	expect(git.merge).not.toHaveBeenCalled();
	const lookup = port(
		{
			action: 'lookup-failure',
			ticket: randomUUID(),
			repo,
			pr,
			id,
			head
		},
		'dcnuc3'
	);
	expect(lookup.failure).toMatchObject({
		head,
		host: 'dcnuc3',
		runnerRevision,
		prerequisite: 'tzd4cw'
	});
});

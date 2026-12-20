import { expect, test } from 'vitest';
import { SpeechServerFactory } from '../../src/lib/factories/SpeechServerFactory';

const session = { kind: 'browser', resource: 'projects', actor: { id: 'account' } } as const;
const now = Date.UTC(2026, 11, 31, 23, 59, 59);
const factory = SpeechServerFactory.authorize(session, now, 10)!;
const quota = { allowed: true, usedSeconds: 10 };
const usage = { correlationId: 'request', quota };
const provider = { correlationId: 'request', result: { text: 'private', mock: true } };

test('only a resolved browser with account-wide scope may reserve', () => {
	for (const candidate of [
		null,
		{ ...session, kind: 'native' as const },
		{ ...session, resource: '*' },
		{ ...session, resource: 'project:x' },
		{ ...session, actor: { id: ' ' } }
	])
		expect(SpeechServerFactory.authorize(candidate, now)).toBeNull();
	expect(factory.target()).toEqual({ actorId: 'account', usageDay: '2026-12-31' });
	expect(factory.usage(10)).toMatchObject({
		remainingSeconds: 0,
		resetAt: '2027-01-01T00:00:00.000Z'
	});
	for (const seconds of [0, 1.5, NaN, 121]) expect(factory.reservation(seconds)).toBeNull();
});

test('rejects denied or inconsistent reservations before emitting a fixed speech intent', () => {
	for (const invalid of [
		{ allowed: false, usedSeconds: 10 },
		{ allowed: true, usedSeconds: 4 },
		{ allowed: true, usedSeconds: 11 },
		{ allowed: true, usedSeconds: NaN }
	])
		expect(factory.prepare(5, invalid, 'request')).toBeNull();
	expect(factory.prepare(5, quota, '')).toBeNull();
	expect(factory.prepare(5, quota, 'request')).toEqual({
		method: 'POST',
		path: '/api/speech',
		actorId: 'account',
		correlationId: 'request',
		durationSeconds: 5,
		...factory.usage(10)
	});
});

test('withholds text until both host receipts match this actor, day and request', () => {
	const intent = factory.prepare(5, quota, 'request')!;
	expect(factory.complete(intent, null, usage)).toBeNull();
	expect(factory.complete(intent, provider, null)).toBeNull();
	expect(factory.complete(intent, { ...provider, correlationId: 'other' }, usage)).toBeNull();
	expect(factory.complete(intent, provider, { ...usage, correlationId: 'other' })).toBeNull();
	expect(
		factory.complete(intent, provider, { ...usage, quota: { ...quota, allowed: false } })
	).toBeNull();
	expect(factory.complete({ ...intent, actorId: 'other' }, provider, usage)).toBeNull();
	expect(
		SpeechServerFactory.authorize(session, now + 1000, 10)!.complete(intent, provider, usage)
	).toBeNull();
	expect(factory.complete(intent, provider, usage)).toEqual({
		text: 'private',
		mock: true,
		durationSeconds: 5,
		...factory.usage(10)
	});
});

test('only an omitted limit defaults to five minutes', () => {
	expect(SpeechServerFactory.authorize(session, now)?.limit).toBe(300);
	for (const limit of [0, -1, 1.5, NaN, Infinity, 3601])
		expect(SpeechServerFactory.authorize(session, now, limit)).toBeNull();
	for (const invalidNow of [NaN, Infinity, -Infinity])
		expect(SpeechServerFactory.authorize(session, invalidNow, 10)).toBeNull();
});

test('rejects blank transcripts, mismatched usage totals, and invalid usage counts', () => {
	const intent = factory.prepare(5, quota, 'request')!;
	expect(
		factory.complete(intent, { ...provider, result: { text: '   ', mock: true } }, usage)
	).toBeNull();
	expect(
		factory.complete(intent, provider, { ...usage, quota: { allowed: true, usedSeconds: 9 } })
	).toBeNull();
	for (const invalidUsed of [-1, 1.5, NaN, Infinity])
		expect(() => factory.usage(invalidUsed)).toThrow('Invalid speech usage');
});

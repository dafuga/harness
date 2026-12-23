// @harness-uid u_o72gd6qwwi
import assert from 'node:assert/strict';
import {
	preview,
	backend,
	initial,
	mockSession,
	wire,
	interactive,
	primary,
	baseFields,
	install
} from './DesignFactory.event';
const demo = preview(initial);
const first = demo.press();
assert(first.view.waitingOnly && first.server.user.waitingOnly);
assert.equal(first.trace.length, 6);
const second = demo.press();
assert.equal(second.server.user.waitingOnly, false);
assert.equal(second.server.history.length, 2);
const fixed = preview({ ...initial, update: 'on' });
fixed.press();
const repeat = fixed.press();
assert.deepEqual(
	[
		repeat.clicks,
		repeat.server.receipts.length,
		repeat.history.length,
		repeat.server.history.length
	],
	[2, 2, 1, 1]
);
const local = preview({
	...initial,
	save: false,
	serverClick: 'none',
	target: 'reverseOrder',
	clientChange: 'none'
}).press();
assert(local.view.reverseOrder && !local.server.user.reverseOrder);
assert.equal(local.server.revision, 0);
assert.equal(local.history.length, 0);
const eventOnly = preview({ ...initial, save: false }).press();
assert.equal(eventOnly.server.receipts.length, 1);
assert.equal(eventOnly.server.history.length, 0);
assert.throws(() => backend({ ...initial, serverClick: 'arbitrary' }));
const server = backend(initial);
const event = { operation: 'plans.preference', id: 'example', revision: 0 };
for (const actor of [
	null,
	{ ...mockSession, workspace: 'other' },
	{ ...mockSession, actor: 'other' },
	{ ...mockSession, grants: ['plans:act'] }
]) {
	assert.throws(() => server.request(event, actor), /Refused/);
	const denied = preview(initial, actor).press();
	assert(!denied.view.waitingOnly && !denied.server.user.waitingOnly);
}
assert.throws(() => server.request({ ...event, target: 'role' }, mockSession));
assert.equal(server.snapshot().revision, 0);
assert(server.request(event, mockSession).applied);
const duplicate = server.request(event, mockSession);
assert(!duplicate.applied && duplicate.reason === 'duplicate');
const stale = server.request({ ...event, id: 'new' }, mockSession);
assert(!stale.applied && stale.reason === 'stale-revision');
assert.equal(server.snapshot().receipts.length, 1);
assert.equal(server.snapshot().history.length, 1);
console.log(
	'Independent effects, callback placement, no-op, denial, duplicate and stale events passed'
);

const config = {
	[primary]: initial,
	'PlanCard.open': { ...initial, local: false, clientChange: 'none' }
};
const planned = wire(config);
assert.deepEqual(planned.gaps, []);
const missing = wire(config, ['countButtonClicks', 'acceptButtonEvent', 'recordPreferenceChange']);
assert.deepEqual(missing.gaps, [
	{ module: 'recordViewChange', controls: [primary], test: 'recordViewChange contract' }
]);
assert.deepEqual(missing.bindings, planned.bindings);
assert.throws(() => wire({ 'Unknown.foo': initial }), /Unknown control/);
const userOnly = interactive(config).press('PlanCard.open');
assert(!userOnly.view.waitingOnly && userOnly.server.user.waitingOnly);
console.log('Multi-control plan, server-only mutation and targeted missing-module report passed');

const field = {
	name: 'newFlag',
	location: 'account',
	type: 'boolean',
	read: 'ownerWithGrant',
	write: 'ownerWithGrant'
} as const;
const draft = { [primary]: { ...initial, target: 'newFlag' } };
assert.throws(() => wire(draft), /Missing field permissions/);
assert.throws(() => wire({}, undefined, [{ name: 'newFlag', type: 'boolean' }]));
assert.throws(() => wire(draft, undefined, [{ ...field, write: 'never' }]), /Read-only/);
assert.throws(() => wire({}, undefined, [field, field]), /Duplicate/);
const restricted = install(draft, [...baseFields, field]);
assert.throws(
	() => restricted.request(event, { ...mockSession, grants: ['plans:act', 'preferences:write'] }),
	/Refused/
);
assert(restricted.request(event, mockSession).applied);
assert.equal(restricted.snapshot().user.newFlag, true);
console.log('Missing, duplicate, read-only and grant-restricted fields checked');

const clientFields = [{ ...field, location: 'client' }] as const;
assert.throws(() => wire(draft, undefined, clientFields), /Client-only/);
const localConfig = {
	[primary]: {
		...initial,
		target: 'newFlag',
		save: false,
		serverClick: 'none',
		serverChange: 'none'
	}
};
const device = interactive(localConfig, mockSession, [...clientFields]).press();
assert.equal(device.sent, null);
assert(!('newFlag' in device.server.user));
assert(!('value' in eventOnly.sent!));
const explicit = preview({ ...initial, sendValue: true }).press();
assert.equal(explicit.sent?.value, true);
assert.deepEqual(Object.keys(explicit.sent!).sort(), [
	'control',
	'id',
	'operation',
	'revision',
	'value'
]);
assert.throws(() => backend(initial).request({ ...event, value: true }, mockSession), /Refused/);
assert.throws(
	() => backend({ ...initial, sendValue: true }).request(event, mockSession),
	/Refused/
);
console.log('Device-only, event-only, single approved value and rejected payloads passed');

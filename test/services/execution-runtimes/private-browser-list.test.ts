import { setTimeout } from 'node:timers/promises';
import { expect, test, vi } from 'vitest';
import type { RelayCommandInput } from '../../../packages/desktop/src/services/networking-security/remote-host-service/relay-link-service/RelayLinkService.types';
import type { BrowserFacts } from '../../../packages/remote/src/models/networking-security/RemoteBrowser.types';
import { ListFacts } from '../../../src/services/execution-runtimes/private-browser-relay-service/ListFacts';

function list() {
	const now: { facts: BrowserFacts } = { facts: { taskTitle: 'Check a date', state: 'live' } };
	const command = vi.fn<(input: RelayCommandInput) => Promise<void>>(async () => undefined);
	return { now, command, facts: new ListFacts(() => now.facts, command, 5) };
}
/** Many looks later. */
const later = () => setTimeout(100);

test('it tells every new connection, then only what changed', async () => {
	const { now, command, facts } = list();
	facts.connected(true);
	await later();
	expect(command.mock.calls).toEqual([[{ type: 'host-facts', facts: now.facts }]]);
	now.facts = { state: 'paused' };
	await later();
	expect(command).toHaveBeenLastCalledWith({ type: 'host-facts', facts: { state: 'paused' } });
	facts.connected(true);
	expect(command).toHaveBeenCalledTimes(3);
	facts.close();
});

test('an older relay is told nothing, and a lost message is sent again', async () => {
	const { now, command, facts } = list();
	facts.connected(false);
	now.facts = {};
	await later();
	expect(command).not.toHaveBeenCalled();
	command.mockRejectedValueOnce(new Error('The relay did not answer.'));
	facts.connected(true);
	await later();
	expect(command).toHaveBeenCalledTimes(2);
	facts.close();
});

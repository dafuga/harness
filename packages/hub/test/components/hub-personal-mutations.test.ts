import { afterEach, expect, test, vi } from 'vitest';
import { createHubPersonalClient } from '../../src/components/projects-sessions/hubPersonalClient.svelte';
import { PersonalMockStore } from '../../src/lib/projects-sessions/personalMockStore';
import { personalDraftId } from '../../src/lib/projects-sessions/personalMockFixtures';
import {
	servePersonal,
	type PersonalApiDeps
} from '../../src/routes/api/hub-personal/personalApiHandlers';

afterEach(() => vi.unstubAllGlobals());

test('the personal client preserves the edited version on conflict and sends only the reviewed version', async () => {
	const ownerId = 'owner';
	const resolve = async () => ({ actor: { id: ownerId }, resource: 'projects' });
	const sessions = { resolve } as unknown as PersonalApiDeps['sessions'];
	const store = new PersonalMockStore();
	vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
		servePersonal(new Request(new URL(path, 'https://hub.test'), init), {
			ownerId,
			sessions,
			store
		})
	);
	const client = createHubPersonalClient();
	await client.load();
	const id = personalDraftId(1);
	const draft = () => client.snapshot?.drafts.find((row) => row.id === id);
	const recipient = draft()?.to;
	await client.actions.editDraft(id, 1, 'Edited');
	await expect(client.actions.sendDraft(id, 1)).rejects.toThrow();
	expect(draft()).toMatchObject({ revision: 2, body: 'Edited', to: recipient, status: 'draft' });
	await client.actions.sendDraft(id, 2);
	expect(draft()).toMatchObject({ status: 'sent', receipt: { mock: true } });
	await client.actions.discardDraft(personalDraftId(2), 1);
	expect(client.snapshot?.drafts.find((row) => row.id === personalDraftId(2))?.status).toBe(
		'discarded'
	);
});

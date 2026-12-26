import { render } from 'svelte/server';
import { expect, test, vi } from 'vitest';
import BrowserSessionWindow from '../../src/components/projects-sessions/hub-home/BrowserSessionWindow.svelte';
import {
	createTakeOverController,
	resolveTakeOverWish,
	type VaultTakeOverWish
} from '../../src/components/projects-sessions/hub-home/vaultTakeOverBridge';
import type { BrowserFacts } from '../../../../remote/src/models/networking-security/RemoteBrowser.types';
import type { PrivateBrowserListItem } from '../../src/components/projects-sessions/hub-home/PrivateBrowserViewer.types';

const syntheticSession: PrivateBrowserListItem & BrowserFacts = {
	hostId: 'box-synth-1',
	sessionId: 'tab-synth-01',
	title: 'Synthetic Checkout',
	computerName: 'studio-box-2',
	online: true,
	state: 'watching',
	taskTitle: 'Pay the monthly fee',
	agentName: 'Billing Agent'
};

const cardWish: VaultTakeOverWish = {
	requestId: 'req-synth-1',
	executor: 'exec-synth-1',
	origin: 'https://billing.example.test',
	tabId: 'tab-synth-01',
	action: 'fill-card'
};

test('Vault takeOver wish is refused when signed out, offline, or mismatched', () => {
	expect(resolveTakeOverWish(cardWish, [syntheticSession], false)).toBeNull();
	expect(resolveTakeOverWish(cardWish, [{ ...syntheticSession, online: false }], true)).toBeNull();
	expect(resolveTakeOverWish({ ...cardWish, tabId: 'other-tab' }, [syntheticSession], true)).toBeNull();
	expect(resolveTakeOverWish({ ...cardWish, origin: 'http://insecure.example' }, [syntheticSession], true)).toBeNull();
});

test('takeOver controller keeps viewer open on Use saved card and closes it on Hand back', () => {
	const opened = vi.fn();
	const closedViewer = vi.fn();
	const reopenedVault = vi.fn();
	const controller = createTakeOverController({
		isSignedIn: () => true,
		getSessions: () => [syntheticSession],
		openViewer: opened,
		closeViewer: closedViewer,
		openVaultRequest: reopenedVault
	});
	expect(controller.handleWish(cardWish)).toBe(true);
	expect(opened).toHaveBeenCalledWith({
		requestId: 'req-synth-1',
		sessionId: 'tab-synth-01',
		canUseSavedCard: true
	});
	const rendered = render(BrowserSessionWindow, {
		props: {
			sessions: [syntheticSession],
			selected: 'tab-synth-01',
			canUseSavedCard: true,
			cardStatus: 'Approve on your iPhone',
			onHandBack: () => controller.handBack(),
			onUseSavedCard: () => controller.useSavedCard(),
			closed: () => {},
			statechanged: () => {},
			ended: () => {}
		}
	}).body;
	expect(rendered).toContain('Synthetic Checkout');
	expect(rendered).toContain('PrivateBrowserViewer');
	expect(controller.useSavedCard()).toBe(true);
	expect(controller.active).not.toBeNull();
	expect(closedViewer).not.toHaveBeenCalled();
	expect(reopenedVault).toHaveBeenCalledWith('req-synth-1');
	controller.handBack();
	expect(controller.active).toBeNull();
	expect(closedViewer).toHaveBeenCalledTimes(1);
	expect(reopenedVault).toHaveBeenCalledTimes(2);
});

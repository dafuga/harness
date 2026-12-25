import type {
	PrivateBrowserAskKind,
	PrivateBrowserViewerState,
	PrivateBrowserViewerView
} from './PrivateBrowserViewer.types';

/** Svelte context key supplied by the host app (Hub) so Reports never imports Hub. */
export const privateBrowserConnectKey = Symbol('private-browser-connect');

/** The words of the approved design. No screen says which browser runs or how a page was opened. */
const labels: Record<PrivateBrowserViewerState, [string, string]> = {
	connecting: ['Connecting', 'working'],
	approval: ['Needs approval', 'waiting'],
	preparing: ['Preparing', 'working'],
	watching: ['Live', 'ready'],
	'taking-control': ['Taking control', 'working'],
	controlling: ['You have control', 'controlling'],
	checking: ['Checking', 'working'],
	held: ['Agent stopped', 'blocked'],
	busy: ['In use', 'working'],
	offline: ['Not connected', 'offline'],
	ended: ['Ended', 'ended']
};

export function statusLabel({ state, status }: PrivateBrowserViewerView) {
	const [label, tone] =
		state === 'watching' && status?.need ? ['Needs you', 'needs-you'] : labels[state];
	return { label, state: tone };
}

/** Said wherever a saved browser opens or closes: only saved sign-ins survive. */
const again = 'Some sites will ask you to sign in again.';

export interface CoverWords {
	icon: 'wait' | 'phone' | 'person' | 'laptop' | 'done';
	title: string;
	text: string;
}

function approvalWords({ code, status }: PrivateBrowserViewerView): CoverWords {
	const icon = 'phone';
	if (code)
		return {
			icon,
			title: 'Approve this device',
			text: 'Open Vault on your iPhone and approve this code.'
		};
	if (status?.continues) return { icon, title: 'Approve on your iPhone to continue', text: '' };
	return {
		icon,
		title: 'Approve on your iPhone',
		text: `Opening this saved browser needs your approval each time. ${again}`
	};
}

function endedWords({ status }: PrivateBrowserViewerView): CoverWords {
	const icon = 'done';
	if (status?.unopened) {
		const said = status.unopened === 'refused' ? 'You said no on your iPhone. ' : '';
		return { icon, title: 'Nothing was opened', text: `${said}The saved browser stays locked.` };
	}
	const text =
		status?.saved === false
			? 'It is locked, but the latest changes could not be saved. The save before that is kept.'
			: `Saved and locked. Opening it again needs your iPhone. ${again}`;
	return { icon, title: 'Browser closed', text };
}

/** The words for a state that shows no page. */
export function coverWords(view: PrivateBrowserViewerView, computer: string): CoverWords {
	switch (view.state) {
		case 'approval':
			return approvalWords(view);
		case 'ended':
			return endedWords(view);
		case 'preparing':
			return {
				icon: 'wait',
				title: 'Preparing the page',
				text: 'The agent is stopped. This takes a few seconds.'
			};
		case 'checking':
			return {
				icon: 'wait',
				title: 'Checking the result',
				text: 'The agent carries on only if the page is in order.'
			};
		case 'busy':
			return {
				icon: 'person',
				title: 'Someone else has control',
				text: 'The screen is hidden until they hand it back.'
			};
		case 'offline':
			return {
				icon: 'laptop',
				title: `${computer} is not answering`,
				text: view.lost
					? 'You had control when the connection dropped, so the agent is stopped.'
					: 'The browser keeps its place. The agent carries on if it can.'
			};
		default:
			return {
				icon: 'wait',
				title: 'Connecting',
				text: `Opening a private connection to ${computer}.`
			};
	}
}

const heldWords = {
	start: [
		'Check this page once',
		'This is normal the first time and after some restarts. Take control, look at the page, then hand it back. After that the agent can work.'
	],
	connection: [
		'The agent is stopped',
		'The connection dropped while you had control. Look at the page, then finish it or close the browser.'
	],
	reload: ['The agent is stopped', 'The page is loaded again. Take control to go on.'],
	result: ['The agent is stopped', 'The page did not look right after you handed it back.']
} as const;

/** What the panel says. `fits` adds the line about the page's size where the screen is smaller. */
export function panelWords({ state, status }: PrivateBrowserViewerView): {
	title: string;
	text: string;
	fits?: boolean;
} {
	if (state === 'taking-control')
		return { title: 'Stopping the agent', text: 'You get control when its current step ends.' };
	if (state === 'controlling')
		return {
			title: 'You have control',
			text: 'The agent is stopped and cannot see the screen or what you type.'
		};
	if (state === 'held') {
		const [title, text] = heldWords[status?.held ?? 'result'];
		return { title, text };
	}
	return status?.need
		? {
				title: 'The agent needs you',
				text: 'Take control, finish the step, then hand it back.',
				fits: true
			}
		: {
				title: 'The agent is working',
				text: 'You are watching. Your taps do nothing until you take control.',
				fits: true
			};
}

export const askWords: Record<PrivateBrowserAskKind, { title: string; text: string; yes: string }> =
	{
		end: {
			title: 'Close this browser?',
			text: 'It is saved and locked. The agent stops working in it.',
			yes: 'Close and save'
		},
		reload: {
			title: 'Page not working?',
			text: 'Harness can load it another way. Anything typed on this page and not saved may be lost.',
			yes: 'Reload it another way'
		}
	};

export function clock(milliseconds: number): string {
	const seconds = Math.max(0, Math.floor(milliseconds / 1000));
	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

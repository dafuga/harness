import type { Component } from 'svelte';
import { render } from 'svelte/server';
import type {
	AvailableChannelOption,
	PersonalAgentDetail,
	PersonalAgentSummary
} from '../../src/components/projects-sessions/hub-home/personalAgents.types';

export const dad: PersonalAgentSummary = {
	id: 'dad',
	name: 'Dad',
	area: 'personal',
	status: { label: 'Your move', tone: 'needs' },
	activity: 'He played Bf5',
	followsLabel: 'follows Dad'
};

export const detail: PersonalAgentDetail = {
	...dad,
	instructions: 'Keep track of my messages with Dad.',
	follows: [{ id: 'dad', name: 'Dad' }],
	channels: [
		{ id: 'family-chess', title: 'Family chess', detail: 'Telegram group · 4 people' },
		{ id: 'sunday', title: 'Sunday lunch', detail: 'Messenger group chat · 6 people' }
	],
	tasks: [
		{
			id: 't1',
			title: 'Your move against Dad',
			meta: 'He played Bf5 at 18:31',
			status: { label: 'Your move', tone: 'needs' }
		},
		{
			id: 't2',
			title: 'Order birthday gift',
			meta: 'Due Sat 12 Dec',
			status: { label: 'Queued #2', tone: 'quiet' }
		}
	],
	tools: [
		{
			kind: 'imessage',
			title: 'iMessage and SMS',
			detail: 'Reads messages with Dad',
			connected: true
		},
		{ kind: 'email', title: 'Email', detail: 'Reads mail with Dad', connected: true },
		{ kind: 'calendar', title: 'Calendar', detail: 'Reads and adds events', connected: true },
		{ kind: 'whatsapp', title: 'WhatsApp', detail: 'Needs a sign-in on your Mac', connected: false }
	]
};

export const channels: AvailableChannelOption[] = [
	{
		id: 'family-chess',
		platform: 'telegram',
		name: 'Family chess',
		detail: '4 people',
		joined: true
	},
	{ id: 'cousins', platform: 'telegram', name: 'Cousins', detail: '9 people', joined: false },
	{ id: 'sailing', platform: 'telegram', name: 'Sailing club', detail: '23 people', joined: false },
	{ id: 'general', platform: 'slack', name: 'general', detail: '31 people', joined: false }
];

export const noop = () => {};

/** Renders a component on the server and returns its markup. */
export const markup = <P extends object>(component: Component<P>, props: P): string =>
	render(component, { props }).body;

/** A stand-in for the trigger element a click would pass in. */
export const trigger = {} as HTMLElement;

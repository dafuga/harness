import { createRawSnippet, mount, type Component } from 'svelte';
import ListRow from '../../../reports/src/components/projects-sessions/hub-home/ListRow.svelte';
import StatusLabel from '../../../reports/src/components/projects-sessions/hub-home/StatusLabel.svelte';
import StepList from '../../../reports/src/components/projects-sessions/hub-home/StepList.svelte';

/** The made-up rows of the approved ListRow and ListGroup pictures, drawn by the real parts. */
type Extra = [Component<never>, object] | string;
const action = () => {};
const eye =
	'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Zm9.5 2.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z';
const review: Extra = [
	StatusLabel as Component<never>,
	{ label: 'Needs review', tone: 'warn', icon: eye }
];
const map: Extra = [
	StepList as Component<never>,
	{
		compact: true,
		label: 'Map',
		steps: Array.from({ length: 9 }, (_, at) => ({
			id: 'step-' + at,
			label: 'Step ' + (at + 1),
			status: at < 4 ? 'done' : at < 7 ? 'current' : 'pending'
		}))
	}
];
const rows: [title: string, quiet: string, button: string, extras?: Extra[]][] = [
	[
		'Task card build missed the design target',
		'Harness · Gemini Neon · needs you',
		'Review',
		[review, '88% design match · target 90% · 3 rounds']
	],
	[
		'Home page build missed the design target',
		'Harness · Astra · needs you',
		'Review',
		[review, '87% design match · target 90% · 2 rounds']
	],
	[
		'Offline download stuck at 0 of 189 on iPhone',
		'TrellisPilot · Opus 5.5 · needs you',
		'Choose',
		['From your comment on Staging']
	],
	['Your turn: chess with your coach', 'Personal · Gemini Neon · needs you', 'Play'],
	['Design ready: calendar for reminders and jobs', 'Harness · Opus 5.5 · needs you', 'Review'],
	[
		'Agree the shared parts for every Hub page',
		'Harness · Opus 5.5 · needs you',
		'Answer',
		[map, 'Map: 4 of 9 · 2 agents working']
	],
	['Reply to Robbie on Slack', 'TrellisPilot · Ember · needs you', 'Read'],
	['Show the draft message with a Copy button', 'Harness · Ember · needs you', 'Read'],
	['Pick how the MRLN seasonal stock is held', 'Marlin · Astra · needs you', 'Choose'],
	['2027 Fairview quilting fair dates are out', 'Quilting · Gemini Neon · needs you', 'Done']
];

const lines = (quiet: string, extras: Extra[]) =>
	createRawSnippet(() => ({
		render: () => '<span class="t"></span>',
		setup(target) {
			for (const extra of [quiet, ...extras]) {
				if (typeof extra !== 'string') {
					mount(extra[0], { target, props: extra[1] as never });
					continue;
				}
				const line = document.createElement('span');
				line.className = 'sub';
				line.textContent = extra;
				target.append(line);
			}
		}
	}));

const group = createRawSnippet(() => ({
	render: () => '<div></div>',
	setup(target) {
		for (const [title, quietLine, label, extras] of rows)
			mount(ListRow, {
				target,
				props: {
					title,
					quietLine,
					dotColor: 'warn',
					buttons: [{ label, tone: label === 'Done' ? 'ok' : undefined }],
					buttonTapped: action,
					meta: extras && lines(quietLine, extras)
				}
			});
	}
}));

const failed = { error: 'The main Mac is not answering.', retry: action };

export function listExample(name: string, state: string): object | undefined {
	if (name !== 'ListRow' && name !== 'ListGroup') return undefined;
	if (state === 'loading') return { title: '', notice: { loading: true } };
	if (state === 'unavailable') return { title: '', notice: failed };
	if (name === 'ListGroup')
		return state === 'empty'
			? { empty: 'Nothing here yet' }
			: { title: 'Needs you', label: 'Open the board', open: action, children: group };
	return {
		title: 'Follow up on the venue hire request',
		quietLine: 'Due now · Bluefern',
		dotColor: 'warn',
		buttons: [{ label: 'Snooze' }, { label: 'Done', tone: 'ok' }],
		buttonTapped: action
	};
}

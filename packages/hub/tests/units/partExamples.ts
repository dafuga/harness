/** Sample data as the final prototype draws it. Every name in it is invented. */
const action = () => {};
const platform = (id: string, name: string) => ({
	id,
	name,
	label: name,
	status: 'Ready',
	available: true
});
const events: Record<string, [string, 'work' | 'personal'][]> = {
	'2026-12-19': [
		['Follow up on the venue booking', 'work'],
		['Check the Fairview fair dates', 'personal']
	],
	'2026-12-20': [['Allotment appointment', 'personal']],
	'2026-12-21': [['Check the Marlin staging build', 'work']],
	'2026-12-22': [['Call Robbie about the quote', 'work']],
	'2026-12-25': [['Approve the Friday Harbor plan', 'work']],
	'2026-12-28': [['Book the kiln for the workshop', 'personal']]
};
const cells = Array.from({ length: 35 }, (_, index) => {
	const at = new Date(Date.UTC(2026, 10, 30 + index));
	const iso = at.toISOString().slice(0, 10);
	const items = (events[iso] ?? []).map(([title, area], n) => ({ key: iso + n, title, area }));
	const today = iso === '2026-12-19';
	return {
		iso,
		day: at.getUTCDate(),
		inMonth: at.getUTCMonth() === 11,
		isToday: today,
		isSelected: today,
		items
	};
});
const samples: Record<string, object> = {
	PageHeader: {
		title: 'Good morning, Jordan',
		summary: '10 tasks need you · 2 reminders due · 4 running'
	},
	UndoMessage: { message: 'Marked done', undo: action },
	PlatformBadges: {
		platforms: [platform('ios', 'iOS'), platform('macos', 'macOS'), platform('web', 'Web')],
		choose: action
	},
	PartContract: {
		contract: {
			inputs: ['task', 'layout: card or row'],
			outputs: ['open', 'done', 'resume'],
			reads: [
				'Only its props. A component has no factory: the page gets the data from its factories.'
			],
			saves: ['Nothing. It asks the page.'],
			states: [],
			errors: []
		}
	},
	PageSpeed: {
		measurements: {
			sizeKB: 182,
			budgetKB: 300,
			loadSeconds: { Mac: 0.6, Web: 0.8, iPhone: 1.1 },
			changeSeconds: -0.1
		}
	},
	ScheduleCalendar: {
		model: { heading: 'December 2026', today: '2026-12-19', selected: '2026-12-19', cells },
		onDayPicked: action,
		onMonthChanged: action
	}
};

const failed = { error: 'The main Mac is not answering.', retry: action };
const nothing: Record<string, string> = {
	PartContract: 'No contract yet',
	PageSpeed: 'Not measured yet',
	ScheduleCalendar: 'Nothing scheduled',
	PrototypeCanvas: 'No screens yet'
};
const emptyCanvas = { review: { images: [] }, title: 'Home' };

/** Props for one picture of a part: its sample data, or what it says while it has none. */
export function partExample(name: string, state: string): object | undefined {
	const data = name === 'PrototypeCanvas' ? emptyCanvas : samples[name];
	if (name === 'PageHeader' && state !== 'default')
		return { ...data, summary: state === 'loading' ? 'Loading…' : 'Could not load' };
	if (state === 'loading' && nothing[name]) return { ...data, notice: { loading: true } };
	if (state === 'unavailable' && nothing[name]) return { ...data, notice: failed };
	if (state === 'empty' && nothing[name]) return { ...data, empty: nothing[name] };
	return state === 'default' ? samples[name] : undefined;
}

/** Supply the normal component's public inputs. Never draw a replacement for the subject. */
export function withState(name: string, props: object, state: string) {
	if (!['empty', 'loading', 'unavailable'].includes(state)) return props;
	const empty = state === 'empty';
	const loading = state === 'loading';
	const text = empty ? 'No tasks yet' : loading ? 'Loading…' : 'Could not load tasks';
	const error = state === 'unavailable' ? text : '';
	const base = {
		...props,
		empty,
		loading,
		busy: loading,
		error,
		disabled: loading,
		unavailable: Boolean(error)
	};
	const overrides: Record<string, object> = {
		HistoryList: { commits: [], emptyText: text },
		TaskBoard: { columns: [{ id: 'active', label: 'Active', tasks: [] }] },
		TaskCard: { summary: text, status: text },
		StatusLabel: { label: text },
		EmptyMessage: { text },
		ListRow: { quietLine: text },
		UndoMessage: { message: text },
		PageHeader: { summary: text },
		NumberTile: { number: 0, status: text },
		MessageBubble: { text },
		MessageBox: { placeholder: text },
		SearchWindow: { query: '', items: [], results: [] },
		StepList: { steps: [] },
		ChoiceList: { choices: [] },
		ScreenGallery: { pictures: [{ url: 'https://example.com/desktop.png', label: text }] },
		ImageCard: { unavailableMessage: text },
		CommentBadge: { count: 0 },
		LoadMeter: { cpu: null, memory: null, disk: null, offline: !!error },
		PartCard: {
			part: { id: 'demo', title: 'Tasks', category: 'Pages', status: text, summary: text }
		},
		SettingRow: { value: text },
		PartContract: {
			contract: { inputs: [], outputs: [], states: [], errors: error ? [error] : [] }
		},
		ScopeSwitch: { value: 'all' },
		VaultRequest: empty ? { request: null } : loading ? { busy: true } : { error, disabled: true },
		SecretForm: empty
			? { requirement: null }
			: loading
				? { busy: true, disabled: true }
				: { error, disabled: true },
		SecureBrowser: empty
			? { site: '' }
			: loading
				? { status: 'handoff', busy: true, disabled: true }
				: { status: 'computer-off', error, disabled: true }
	};
	return { ...base, ...overrides[name] };
}

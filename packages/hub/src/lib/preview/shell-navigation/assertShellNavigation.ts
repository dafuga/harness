// @harness-uid u_kmnkz3xjrc
/** TestFactory acceptance only. Supply the generated nav and the layout's real href rewriter. */
export function assertShellNavigation(
	items: readonly { id: string; href: string; label: string; icon: string }[],
	rewritePreviewHref: (href: string) => string
): void {
	for (const id of [
		'home',
		'tasks',
		'agents',
		'plans',
		'reminders',
		'projects',
		'scheduled',
		'vault',
		'settings',
		'needs-you'
	]) {
		const matches = items.filter((item) => item.id === id);
		if (matches.length !== 1) throw new Error('Expected one navigation item for ' + id);
		const [item] = matches;
		if (item.href !== '/' + id) throw new Error('Wrong shell href for ' + id);
		if (rewritePreviewHref(item.href) !== '/preview/' + id)
			throw new Error('Wrong preview destination for ' + id);
		if (id === 'needs-you' && (item.label !== 'Needs you' || !item.icon.trim()))
			throw new Error('Missing Needs you label or icon');
	}
}

// Capture only location.pathname and the current links in the visible navigation.
// On phones expand More to inspect links inside it. Use the invented mock-ask fixture.
export function assertShellHistory(
	steps: readonly { pathname: string; currentIds: readonly string[] }[]
): void {
	const expected = [
		['direct Tasks', '/preview/tasks', 'tasks'],
		['select Needs you', '/preview/needs-you', 'needs-you'],
		['open answer', '/preview/needs-you/mock-ask', 'needs-you'],
		['Back to list', '/preview/needs-you', 'needs-you'],
		['Back to Tasks', '/preview/tasks', 'tasks'],
		['direct list', '/preview/needs-you', 'needs-you'],
		['direct answer', '/preview/needs-you/mock-ask', 'needs-you']
	];
	if (steps.length !== expected.length) throw new Error('Incomplete shell history sequence');
	expected.forEach(([action, pathname, id], index) => {
		const step = steps[index];
		if (step.pathname !== pathname) throw new Error('Wrong location after ' + action);
		if (step.currentIds.length !== 1 || step.currentIds[0] !== id)
			throw new Error('Wrong active navigation after ' + action);
	});
}

function fits(width: number, box: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>) {
	return (
		box.left >= 0 &&
		box.right <= width &&
		box.top >= 0 &&
		box.right - box.left >= 44 &&
		box.bottom - box.top >= 44
	);
}

/** Pass visible, hit-tested controls only, measured with getBoundingClientRect(). */
export function assertShellFit(
	width: number,
	scrollWidth: number,
	controls: Partial<
		Record<'personal' | 'feedback' | 'more', Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>>
	>
): void {
	if (scrollWidth > width) throw new Error('Shell scrolls horizontally');
	const required = ['personal', 'feedback'] as const;
	const names = width <= 390 ? [...required, 'more' as const] : required;
	for (const [index, name] of names.entries()) {
		const box = controls[name];
		if (!box || !fits(width, box)) throw new Error('Missing, clipped or undersized ' + name);
		for (const other of names.slice(0, index)) {
			const prior = controls[other]!;
			if (
				Math.max(box.left, prior.left) < Math.min(box.right, prior.right) &&
				Math.max(box.top, prior.top) < Math.min(box.bottom, prior.bottom)
			)
				throw new Error(name + ' overlaps ' + other);
		}
	}
}

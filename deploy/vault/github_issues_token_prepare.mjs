/* global document, location, window, Event, getComputedStyle */
// Each invocation advances only form controls. Issuance lives in the separate capture policy.
export function prepareGitHubToken(origin, path, expires, requireCurrentForm, prepareCurrent) {
	if (
		window !== window.top ||
		location.origin !== origin ||
		location.pathname !== path ||
		location.search ||
		location.hash ||
		document.readyState !== 'complete'
	)
		return null;
	const opener = document.querySelector('[data-target="fgpat-confirmation-dialog.button"]');
	const form = opener?.form || opener?.closest('form');
	if (
		!form ||
		getComputedStyle(opener).visibility !== 'hidden' ||
		getComputedStyle(document.documentElement).opacity !== '0'
	)
		return null;

	const text = (node) => node?.textContent.trim().replace(/\s+/g, ' ');
	const label = (node) => {
		const references = node.getAttribute('aria-labelledby')?.split(/\s+/);
		return (
			node.getAttribute('aria-label') ||
			references
				?.map((id) => text(document.getElementById(id)))
				.join(' ')
				.trim() ||
			text(node)
		);
	};
	const one = (scope, selector, predicate) => {
		const matches = [...scope.querySelectorAll(selector)].filter(predicate);
		return matches.length === 1 ? matches[0] : null;
	};
	const control = (scope, expected) =>
		one(
			scope,
			'button,summary,[role="button"]',
			(node) => node.getClientRects().length && label(node) === expected
		);
	const field = (selector, expected) =>
		one(
			form,
			selector,
			(node) =>
				node.getClientRects().length &&
				(label(node) === expected ||
					[...(node.labels || [])].some((item) => text(item) === expected))
		);
	const set = (node, value) => {
		if (node.value === value) return;
		node.value = value;
		node.dispatchEvent(new Event('input', { bubbles: true }));
		node.dispatchEvent(new Event('change', { bubbles: true }));
	};
	const click = (node) => {
		const control = node?.closest('a,button,input,label');
		if (
			(control && control !== node) ||
			!node ||
			!node.getClientRects().length ||
			node.disabled ||
			node.matches(
				'button:not([type="button"]),input:not([type="radio"],[type="checkbox"]),a,label'
			)
		)
			return false;
		node.click();
		return true;
	};

	const currentOwner = form.querySelector('#resource-owner-select-panel-button');
	if (currentOwner)
		return prepareCurrent(form, currentOwner, { text, field, set, one, click, control });
	if (requireCurrentForm) return null;

	const owner = control(form, 'Resource owner');
	const name = field('input[type="text"],input:not([type])', 'Token name');
	const selectedMode = one(form, 'input[type="radio"]', (node) =>
		[...(node.labels || [])].some((item) => text(item)?.startsWith('Only select repositories'))
	);
	if (!owner || text(owner) !== 'dafuga' || !name || !selectedMode) return null;

	set(name, 'buildflexity-slack-qa-github-issues');
	if (!selectedMode.checked) {
		click(selectedMode);
		return null;
	}
	if (!setExpiry() || !selectRepository() || !selectIssues()) return null;
	return 'form prepared';

	function setExpiry() {
		const select = field('select', 'Expiration');
		const ninety =
			select && [...select.options].find((option) => /^90 days\b/.test(option.label.trim()));
		if (ninety) {
			set(select, ninety.value);
			return select.value === ninety.value;
		}
		const date = field('input[type="date"]', 'Expiration');
		if (date) {
			set(date, expires);
			return date.value === expires;
		}
		const custom =
			select &&
			[...select.options].find((option) => /^Custom(?:…|\.\.\.)?$/.test(option.label.trim()));
		if (custom) set(select, custom.value);
		return false;
	}

	function selectRepository() {
		if (control(form, 'Remove buildflexity')) return true;
		const repoButton = control(form, 'Select repositories');
		const repo = one(
			form,
			'input[type="checkbox"],button,[role="menuitemcheckbox"]',
			(element) =>
				element.getClientRects().length &&
				(label(element) === 'dafuga/buildflexity' ||
					[...(element.labels || [])].some((item) => text(item) === 'buildflexity'))
		);
		if (repo) click(repo);
		else if (
			!repoButton?.closest('details')?.open &&
			repoButton?.getAttribute('aria-expanded') !== 'true'
		)
			click(repoButton);
		return false;
	}

	function selectIssues() {
		const heading = one(form, 'h3,[role="heading"]', (node) => text(node) === 'Issues');
		if (!heading) {
			const permissions = control(form, 'Add permissions');
			const issues = one(
				form,
				'button,[role="menuitemcheckbox"]',
				(node) => node.getClientRects().length && label(node) === 'Issues'
			);
			if (issues) click(issues);
			else if (
				!permissions?.closest('details')?.open &&
				permissions?.getAttribute('aria-expanded') !== 'true'
			)
				click(permissions);
			return false;
		}
		for (let row = heading.parentElement; row && row !== form; row = row.parentElement) {
			if (row.querySelectorAll('h3,[role="heading"]').length !== 1) return false;
			if (control(row, 'Access:Read and write') || control(row, 'Access: Read and write'))
				return true;
			const current = control(row, 'Access:Read-only') || control(row, 'Access: Read-only');
			if (!current) continue;
			const write = one(
				row,
				'button,[role="menuitemradio"],input[type="radio"]',
				(node) =>
					node.getClientRects().length &&
					(label(node) === 'Read and write' ||
						[...(node.labels || [])].some((item) => text(item) === 'Read and write'))
			);
			if (write) click(write);
			else if (
				!current.closest('details')?.open &&
				current.getAttribute('aria-expanded') !== 'true'
			)
				click(current);
			return false;
		}
		return false;
	}
}

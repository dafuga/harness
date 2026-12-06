/* global document */
// React menu controls advance the current GitHub form. Final scope checks run before submission.
export function prepareCurrentGitHubForm(form, owner, { text, field, set, one, click, control }) {
	const name = field('input[name="user_programmatic_access[name]"]', 'Token name *');
	const selected = form.querySelector('input[name="install_target"][value="selected"]');
	if (text(owner) !== 'dafuga' || !name || !selected) return null;
	set(name, 'buildflexity-slack-qa-github-issues');
	if (!selected.checked) {
		click(selected);
		return null;
	}
	if (!setCurrentExpiry() || !selectCurrentRepository() || !setCurrentIssues()) return null;
	return 'form prepared';
	function setCurrentExpiry() {
		const expiry = form.querySelector('input[name="user_programmatic_access[default_expires_at]"]');
		if (expiry?.value === '90') return true;
		const ninety = one(
			form,
			'button[role="menuitemradio"]',
			(node) => node.getClientRects().length && /^90 days \(/.test(text(node))
		);
		const menu = one(
			form,
			'button[id^="action-menu-"]',
			(node) => node.getClientRects().length && /^\d+ days \(/.test(text(node))
		);
		click(ninety || menu);
		return false;
	}

	function selectCurrentRepository() {
		const picker = form.querySelector('#repository-menu-list-button');
		if (form.querySelector('input[name="repository_ids[]"][value="695389920"]')) {
			if (picker?.getAttribute('aria-expanded') !== 'true') return true;
			click(picker);
			return false;
		}
		if (picker?.getAttribute('aria-expanded') === 'true') {
			const search = form.querySelector('#repository-menu-list-filter');
			if (search) set(search, 'buildflexity');
			const option = one(
				form,
				'[role="listbox"][aria-label="repositories"] button[role="option"]',
				(node) => node.getClientRects().length && /^dafuga\/buildflexity(?: |$)/.test(text(node))
			);
			click(option);
		} else click(picker);
		return false;
	}

	function setCurrentIssues() {
		const permission = form.querySelector('input[name="integration[default_permissions][issues]"]');
		const add = one(
			form,
			'button[aria-label="Add permissions"]',
			(node) => node.getClientRects().length
		);
		const pickerOpen = add?.getAttribute('aria-expanded') === 'true';
		if (permission?.value === 'write' && !pickerOpen) return true;
		if (permission?.value === 'none') {
			const option = one(
				document,
				'[role="dialog"] li[role="option"]',
				(node) => node.getClientRects().length && text(node) === 'Issues'
			);
			if (option && pickerOpen) click(option);
			else if (!pickerOpen) click(add);
		} else if (pickerOpen) click(add);
		else if (permission?.value === 'read') chooseWriteAccess();
		return false;
	}

	function chooseWriteAccess() {
		const heading = one(form, 'h3,h4,[role="heading"]', (node) => text(node) === 'Issues');
		for (let row = heading?.parentElement; row && row !== form; row = row.parentElement) {
			const current = control(row, 'Access:Read-only') || control(row, 'Access: Read-only');
			if (current) {
				const write = one(
					document,
					'li[role="menuitem"]',
					(node) => node.getClientRects().length && text(node) === 'Read and write'
				);
				if (write && current.getAttribute('aria-expanded') === 'true') click(write);
				else if (current.getAttribute('aria-expanded') !== 'true') click(current);
				return;
			}
		}
	}
}

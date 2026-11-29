/* global document, location, window, getComputedStyle, CSSStyleSheet, MutationObserver, FormData */
// Runs before page scripts on each document in the task-owned tab.
export function installPrivacyMask() {
	const cover = new CSSStyleSheet();
	cover.replaceSync('* { visibility: hidden !important; } ::backdrop { opacity: 0 !important; }');
	document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
	const mask = () => {
		const root = document.documentElement;
		if (!root) return;
		if (!document.adoptedStyleSheets.includes(cover))
			document.adoptedStyleSheets = [...document.adoptedStyleSheets, cover];
		if (
			root.style.getPropertyValue('opacity') !== '0' ||
			root.style.getPropertyPriority('opacity') !== 'important'
		)
			root.style.setProperty('opacity', '0', 'important');
		if (root.getAttribute('aria-hidden') !== 'true') root.setAttribute('aria-hidden', 'true');
	};
	new MutationObserver(mask).observe(document, {
		childList: true,
		subtree: true,
		attributes: true,
		attributeFilter: ['style', 'aria-hidden']
	});
	mask();
}

export function githubTokenPage(stage, path, origin, expires) {
	const formPath = '/settings/personal-access-tokens/new';
	const generateSelector = '[data-target="fgpat-confirmation-dialog.button"]';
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
	const fieldLabel = (field, expected) =>
		label(field) === expected || [...(field.labels || [])].some((item) => text(item) === expected);
	const one = (scope, selector, predicate = () => true) => {
		const matches = [...scope.querySelectorAll(selector)].filter(predicate);
		return matches.length === 1 ? matches[0] : null;
	};
	const button = (scope, name) =>
		one(scope, 'button,summary,[role="button"]', (element) => label(element) === name);
	const hasText = (scope, name) =>
		[...scope.querySelectorAll('span,div,p,strong,summary')].some((node) => text(node) === name);
	const masked = (element) =>
		getComputedStyle(document.documentElement).opacity === '0' &&
		document.documentElement.getAttribute('aria-hidden') === 'true' &&
		getComputedStyle(element).visibility === 'hidden';

	if (window !== window.top || location.origin !== origin || location.pathname !== path)
		return null;
	if (stage === 'capture') return readCredential();
	if (path !== formPath || location.search || location.hash) return null;

	const generate = one(document, generateSelector);
	const form = generate?.form || generate?.closest('form');
	if (!form || !masked(generate) || document.readyState !== 'complete') return null;
	const action = new URL(form.action);
	if (
		action.origin !== origin ||
		action.pathname !== '/settings/personal-access-tokens' ||
		form.method !== 'post' ||
		action.search ||
		action.hash
	)
		return null;
	if (!scopeMatches(form)) return 'scope unconfirmed';
	if (stage === 'scope') return 'scope verified';
	if (stage === 'open') {
		if (generate.disabled || generate.type !== 'button' || form.target) return null;
		generate.click();
		return 'dialog requested';
	}
	if (stage === 'confirm' || stage === 'submit') {
		const dialog = one(
			document,
			'dialog[open],[role="dialog"]',
			(element) => element.getClientRects().length > 0 && !element.closest('[hidden]')
		);
		const submit =
			dialog &&
			one(dialog, 'button', (element) =>
				/^(Generate token|Generate|Confirm)$/.test(label(element))
			);
		const submitForm = submit?.form || submit?.closest('form');
		if (
			!submit ||
			submit.disabled ||
			submit.type !== 'submit' ||
			submit.name ||
			!masked(submit) ||
			submitForm !== form ||
			submit.hasAttribute('formaction') ||
			submit.hasAttribute('formmethod') ||
			submit.hasAttribute('formtarget') ||
			form.target
		)
			return null;
		if (stage === 'confirm') return 'confirmation verified';
		submit.click();
		return 'submission attempted';
	}
	return null;

	function scopeMatches(scope) {
		const currentOwner = one(scope, '#resource-owner-select-panel-button');
		if (currentOwner) return currentScopeMatches(scope, currentOwner);
		const tokenName = one(scope, 'input', (input) => fieldLabel(input, 'Token name'));
		const owner = button(scope, 'Resource owner');
		const onlySelected = one(
			scope,
			'input[type="radio"]',
			(input) =>
				input.checked &&
				[...(input.labels || [])].some((item) => text(item)?.startsWith('Only select repositories'))
		);
		const expiry = one(scope, 'select', (select) => fieldLabel(select, 'Expiration'));
		const duration = expiry?.selectedOptions[0]?.label.trim();
		const customExpiry = one(
			scope,
			'input[type="date"]',
			(input) => input.getClientRects().length && fieldLabel(input, 'Expiration')
		);
		const correctExpiry = customExpiry
			? customExpiry.value === expires
			: /^90 days\b/.test(duration || '');
		return (
			tokenName?.value === 'buildflexity-slack-qa-github-issues' &&
			text(owner) === 'dafuga' &&
			Boolean(onlySelected) &&
			correctExpiry &&
			soleBuildFlexityRepository(scope) &&
			Boolean(button(scope, 'Repositories (2)')) &&
			Boolean(button(scope, 'Account (0)')) &&
			permissionLevelsMatch(scope)
		);
	}

	function currentScopeMatches(scope, owner) {
		const fields = new FormData(scope);
		const sole = (field, expected) => {
			const values = fields.getAll(field);
			return values.length === 1 && values[0] === expected;
		};
		const owners = fields.getAll('target_name');
		const permission = 'integration[default_permissions]';
		const allowed = new Map([
			[permission + '[issues]', 'write'],
			[permission + '[metadata]', 'read']
		]);
		const formFields = new Set([
			'authenticity_token',
			'filter',
			'target_name',
			'install_target',
			'repository_ids[]',
			'user_programmatic_access[name]',
			'user_programmatic_access[description]',
			'user_programmatic_access[default_expires_at]',
			'user_programmatic_access[custom_expires_at]'
		]);
		const allowedField = ([key, value]) => {
			if (formFields.has(key)) return true;
			return (
				/^integration\[default_permissions\]\[[a-z_]+\]$/.test(key) &&
				value === (allowed.get(key) || 'none')
			);
		};
		return (
			text(owner) === 'dafuga' &&
			owners.length > 0 &&
			owners.every((value) => value === 'dafuga') &&
			sole('user_programmatic_access[name]', 'buildflexity-slack-qa-github-issues') &&
			sole('install_target', 'selected') &&
			sole('repository_ids[]', '695389920') &&
			sole('user_programmatic_access[default_expires_at]', '90') &&
			sole('user_programmatic_access[custom_expires_at]', '') &&
			[...fields].every(allowedField) &&
			[...allowed].every(([key, value]) => sole(key, value))
		);
	}

	function soleBuildFlexityRepository(scope) {
		const selected = one(scope, '[aria-label="dafuga/buildflexity"]');
		const remove = button(scope, 'Remove buildflexity');
		return (
			hasText(scope, 'Selected 1 repository.') &&
			Boolean(selected && remove) &&
			(selected.contains(remove) || selected.parentElement?.contains(remove))
		);
	}

	function permissionLevelsMatch(scope) {
		const headings = [...scope.querySelectorAll('h3,[role="heading"]')];
		const access = (name) => {
			const heading = headings.filter((element) => text(element) === name);
			if (heading.length !== 1) return null;
			const accessControl = (element) => /^Access:/.test(label(element));
			for (let row = heading[0].parentElement; row && row !== scope; row = row.parentElement) {
				if (headings.some((item) => item !== heading[0] && row.contains(item))) break;
				const control = one(row, 'button,summary,[role="button"]', accessControl);
				if (control) return label(control).replace(/^Access:\s*/, '');
			}
			return null;
		};
		const levels = [...scope.querySelectorAll('button,summary,[role="button"]')].filter((element) =>
			/^Access:/.test(label(element))
		);
		return (
			levels.length === 2 &&
			access('Issues') === 'Read and write' &&
			access('Metadata') === 'Read-only' &&
			Boolean(button(scope, 'Remove Issues'))
		);
	}

	function readCredential() {
		if (!masked(document.documentElement) || !document.body || !masked(document.body)) return null;
		const candidates = new Set();
		for (const element of document.querySelectorAll('#new-oauth-token,clipboard-copy[value]')) {
			for (const value of [element.getAttribute('value'), text(element)]) {
				if (/^github_pat_[A-Za-z0-9_]{40,117}$/.test(value || '')) candidates.add(value);
			}
		}
		return candidates.size === 1 ? [...candidates][0] : null;
	}
}

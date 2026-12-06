export const vaultAddLoginRunData = {
	name: 'VaultAddLoginDialog',
	runId: 'run-ISWh5R',
	data: [
		{
			name: 'Vault add-login request store / API',
			description:
				'Loads pending add-login request (site, computer, expiry) and submits approve/deny decisions.',
			usedBy: ['VaultAddLoginDialog'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Request expiry countdown helper',
			description:
				"Pure helper converting the request's expiry time into seconds remaining, formatting countdown text, and reporting expiration.",
			usedBy: ['VaultAddLoginDialog'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Biometric confirmation gate',
			description:
				'Asks the device for biometric confirmation before approve and review actions run.',
			usedBy: ['VaultAddLoginDialog approve and review actions'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Add-login decision actions',
			description:
				'Mutation actions for the add-login request: approve after biometric gate, deny without gate, review handoff.',
			usedBy: ['VaultAddLoginDialog decision buttons'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Add-login dialog controller',
			description:
				"Owns the dialog's open/closed state; disables actions while in flight or once countdown reaches zero.",
			usedBy: ['VaultAddLoginDialog'],
			repoPath: 'NEW',
			status: 'new'
		}
	],
	sections: [
		{ name: 'Header', description: "Dialog title 'Add login' and close icon button." },
		{
			name: 'Login details',
			description:
				"'Login' heading, line 'Add a login for npm', and Site, Computer, Time left rows."
		},
		{
			name: 'Action buttons',
			description: "Three buttons: 'Review with Face ID', 'Add with Face ID', and 'Deny'."
		}
	],
	shared: [
		{
			name: 'Dialog surface',
			description: 'Whole VaultAddLoginDialog panel.',
			usedBy: ['VaultAddLoginDialog'],
			decision: 'reuse',
			library: 'DialogFrame',
			designMatch: 'DialogFrame'
		},
		{
			name: 'Icon button',
			description: 'Icon-only close button in dialog header.',
			usedBy: ['Header'],
			decision: 'adapt',
			library: 'IconOnlyCloseButton',
			designMatch: 'IconOnlyCloseButton'
		},
		{
			name: 'Card frame',
			description: 'Generic container that the Login card is built from.',
			usedBy: ['Login card'],
			decision: 'reuse',
			library: 'CardFrame',
			designMatch: 'CardFrame'
		},
		{
			name: 'Login card',
			description:
				'Card that holds the Login heading, the line Add a login for npm, and label and value pairs for Site (npmjs.com), Computer (Studio Mac) and Time left (45s).',
			usedBy: ['Login details'],
			decision: 'new',
			library: '',
			designMatch: null
		},
		{
			name: 'Label and value pair',
			description: 'Short label paired with its value for Site, Computer, and Time left.',
			usedBy: ['Login card'],
			decision: 'reuse',
			library: 'LabelValuePair',
			designMatch: 'LabelValuePair'
		},
		{
			name: 'Action button',
			description: 'Button with text label and icon for Review, Add, and Deny.',
			usedBy: ['Action buttons'],
			decision: 'adapt',
			library: 'LabeledIconButton',
			designMatch: 'LabeledIconButton'
		}
	],
	elements: [
		{ name: 'Header', ids: ['e2'] },
		{ name: 'Login details', ids: ['e8'] },
		{ name: 'Action buttons', ids: ['e21'] },
		{ name: 'Dialog surface', ids: ['e1'] },
		{ name: 'Icon button', ids: ['e4'] },
		{ name: 'Card frame', ids: ['e10'] },
		{ name: 'Login card', ids: ['e8'] },
		{ name: 'Label and value pair', ids: ['e12'] },
		{ name: 'Action button', ids: ['e22'] }
	]
};

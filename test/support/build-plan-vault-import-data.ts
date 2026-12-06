export const vaultImportRunData = {
	name: 'VaultImportDialog',
	runId: 'run-LlPj6J',
	data: [
		{
			name: 'Password import request store / API',
			description:
				'Loads pending password import request (source, broker device, entry count, expiry deadline, services) and holds status.',
			usedBy: ['VaultImportDialog import summary section'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Request expiry timer controller',
			description:
				"Tracks the seconds remaining until the request's expiry deadline and signals when the request has lapsed.",
			usedBy: ['VaultImportDialog import summary section'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Requested services helper',
			description: 'Pure helper normalizing requested service entries into a stable display order.',
			usedBy: ['VaultImportDialog services section'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Device biometric confirmation',
			description:
				'Requests the device biometric check that must succeed before an approval of the import request is submitted.',
			usedBy: ['VaultImportDialog action row'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Import decision actions',
			description:
				'Submits approve or deny decision for the pending import request, with approval gated on biometric confirmation.',
			usedBy: ['VaultImportDialog action row'],
			repoPath: 'NEW',
			status: 'new'
		},
		{
			name: 'Dialog open/close controller',
			description: 'Owns open or closed state of the import dialog and handles its close control.',
			usedBy: ['VaultImportDialog panel'],
			repoPath: 'NEW',
			status: 'new'
		}
	],
	sections: [
		{ name: 'Header', description: "Dialog title bar with heading 'Password import request'." },
		{
			name: 'Import summary',
			description: "Heading 'Import' followed by Broker, Source, Entries, and Time left rows."
		},
		{ name: 'Services', description: "Heading 'Services' followed by Service name row." },
		{ name: 'Action row', description: "Contains 'Import with Face ID' and 'Deny' buttons." }
	],
	shared: [
		{
			name: 'Icon button',
			description: 'Icon-only close button in dialog header. Matches IconOnlyCloseButton.',
			usedBy: ['Header'],
			decision: 'reuse',
			library: 'IconOnlyCloseButton',
			designMatch: 'IconOnlyCloseButton'
		},
		{
			name: 'Card frame',
			description: 'Boxed container around grouped content in the dialog body. Matches CardFrame.',
			usedBy: ['Detail card'],
			decision: 'reuse',
			library: 'CardFrame',
			designMatch: 'CardFrame'
		},
		{
			name: 'Detail card',
			description:
				'Titled card built from the card frame, holding a section heading and label value pairs. Import summary shows Broker, Source, Entries and Time left pairs. Services shows a Service name pair.',
			usedBy: ['Import summary', 'Services'],
			decision: 'new',
			library: '',
			designMatch: null
		},
		{
			name: 'Label value pair',
			description:
				'Label text paired with value text such as Broker, Time left, or Service name. Matches LabelValuePair.',
			usedBy: ['Detail card'],
			decision: 'reuse',
			library: 'LabelValuePair',
			designMatch: 'LabelValuePair'
		},
		{
			name: 'Action button',
			description: 'Labeled button for dialog actions showing Import with Face ID and Deny.',
			usedBy: ['Action row'],
			decision: 'reuse',
			library: 'TextButton',
			designMatch: 'TextButton'
		}
	],
	elements: [
		{ name: 'Header', ids: ['e5'] },
		{ name: 'Import summary', ids: ['e10'] },
		{ name: 'Services', ids: ['e25'] },
		{ name: 'Action row', ids: ['e31'] },
		{ name: 'Icon button', ids: ['e6'] },
		{ name: 'Card frame', ids: ['e10', 'e25'] },
		{ name: 'Detail card', ids: ['e10'] },
		{ name: 'Label value pair', ids: ['e13'] },
		{ name: 'Action button', ids: ['e32'] }
	]
};

// @harness-uid u_dakcgp2ade
export const codexStartupMenus = [
	{
		cli: 'codex',
		kind: 'folder trust',
		patterns: [/^\s*Trust this directory\?/im, /(?:^|\n)\s*[›❯]?\s*1\. Trust and continue\b/iu]
	},
	{
		cli: 'codex',
		kind: 'sign-in',
		patterns: [
			/Choose how you want to use Codex\.|Welcome to Codex/i,
			/sign in|Press enter to continue/i
		]
	},
	{
		cli: 'codex',
		kind: 'hook trust',
		patterns: [/Review hooks/i, /Trust all and continue/i, /Continue without trusting/i]
	},
	{
		cli: 'codex',
		kind: 'resume picker',
		patterns: [
			/^\s*(?:Resume a previous session|Resume session|Select a session to resume)\s*$/im,
			/enter (?:to )?(?:resume|select|continue)|esc (?:to )?(?:back|cancel)/i
		]
	},
	{
		cli: 'codex',
		kind: 'working-directory picker',
		patterns: [
			/^\s*(?:Choose (?:a|the|your) working directory|Select (?:a|the) working directory|Working directory)\s*[:?]?\s*$/im,
			/enter (?:to )?(?:select|continue|confirm)|esc (?:to )?back/i
		]
	},
	{
		cli: 'codex',
		kind: 'agent command center',
		patterns: [
			/^\s*Agent Command Center\s*$/im,
			/enter (?:to )?(?:open|select|continue)|(?:New|Resume) session/i
		]
	}
] as const;

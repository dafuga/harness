export const categories = ['Pages', 'Components', 'Factories'] as const;
export const projectTabs = [...categories, 'Platforms', 'Overview'] as const;
export const harnessProjectTabs = [
	...categories,
	'Modules',
	'Code',
	'Platforms',
	'Overview'
] as const;

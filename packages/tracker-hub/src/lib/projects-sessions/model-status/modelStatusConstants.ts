export const modelStatusJobName = 'model-status';

export const modelStatusEfforts = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

export const modelStatusTaskTypes = [
	'module-job',
	'simple',
	'default',
	'hard',
	'coordinator',
	'design',
	'deploy',
	'computer-use'
] as const;

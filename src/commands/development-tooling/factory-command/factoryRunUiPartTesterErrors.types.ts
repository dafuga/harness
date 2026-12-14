export type UiPartFailureStage =
	| 'input'
	| 'schema'
	| 'proof'
	| 'bundle'
	| 'compile'
	| 'host'
	| 'remote-runner'
	| 'render';

export type TransportDetail = {
	transportStep?: string;
	exitCode?: number;
	stderr?: string;
};

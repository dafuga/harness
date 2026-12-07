import type { FactoryLineRunnerOptions, FactoryRunHandle, FactoryRunRequest } from './FactoryLineRunner.types';

export class FactoryLineRunner {
	constructor(private readonly options: FactoryLineRunnerOptions) {}

	start(request: FactoryRunRequest): FactoryRunHandle {
		throw new Error(`not implemented: ${this.options.spec.name}/${request.runId}`);
	}
}

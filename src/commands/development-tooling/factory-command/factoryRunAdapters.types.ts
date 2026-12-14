// @harness-uid u_kw7hf3onif
import type { taskCalls } from './factoryActionShapes';

export type TasksDataPort = (
	operation: typeof taskCalls.read._output.operation | typeof taskCalls.write._output.operation,
	args: Record<string, unknown>
) => Promise<Record<string, unknown>>;

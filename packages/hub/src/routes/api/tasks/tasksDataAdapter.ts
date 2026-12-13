// @harness-generated tasks-api-v1
import { executeReadTasks } from '../../../../../../output/built-factories/ReadTasks/steps/read-tasks/read-tasks';
import { executeReadTaskDetail } from '../../../../../../output/built-factories/ReadTaskDetail/steps/read-task-detail/read-task-detail';
import { executeControlTask } from '../../../../../../output/built-factories/ControlTask/steps/control-task/control-task';
import { executeOpenTaskChat } from '../../../../../../output/built-factories/OpenTaskChat/steps/open-task-chat/open-task-chat';
import * as TasksData from '../../../lib/data/TasksData';
import type { HubEnv } from '../../../configs/development-tooling/hubEnvConfig.types';

export type TaskDataCall = (
	action: string,
	input: Record<string, unknown>
) => Promise<Record<string, unknown>>;
type TaskDatabase = NonNullable<HubEnv['DB']>;
const asRecord = async <T extends object>(result: Promise<T>): Promise<Record<string, unknown>> =>
	(await result) as unknown as Record<string, unknown>;
export function taskDataAdapter(db: TaskDatabase, ownerId: string): TaskDataCall {
	return async (_action, input) => {
		switch (input.operation) {
			case 'ReadTasks':
				return executeReadTasks(input, {
					d1: (_op, request) =>
						asRecord(
							TasksData.listTasks(db, ownerId, {
								cursor: request.cursor as string | undefined,
								limit: request.limit as number | undefined,
								status: request.status as string | undefined
							})
						)
				});
			case 'ReadTaskDetail':
				return executeReadTaskDetail(input, {
					d1: (_op, request) => asRecord(TasksData.readTask(db, ownerId, request.taskId as string))
				});
			case 'ControlTask':
				return executeControlTask(input, {
					d1: (_op, request) =>
						asRecord(
							TasksData.requestTaskControl(
								db,
								ownerId,
								request.taskId as string,
								request.action as Parameters<typeof TasksData.requestTaskControl>[3],
								request.requestId as string
							)
						)
				});
			case 'OpenTaskChat':
				return executeOpenTaskChat(input, {
					d1: (_op, request) =>
						asRecord(
							TasksData.openTaskChat(
								db,
								ownerId,
								request.taskId as string,
								request.message as string,
								request.requestId as string
							)
						)
				});
			default:
				throw new Error('Unsupported TasksData operation');
		}
	};
}

import type { filterTaskBoard } from '../../lib/factories/tasksView';

export type Columns = ReturnType<typeof filterTaskBoard>['columns'];

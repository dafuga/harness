type CodedError = Error & { code: string };

function codedError(code: string, message: string): CodedError {
  const error = new Error(message) as CodedError;
  error.code = code;
  return error;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function slugify(value: string): string {
  const cleaned = value.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
  return cleaned === '' ? 'item' : cleaned;
}

function itemName(value: unknown): string {
  if (typeof value === 'string') {
    const name = value.trim();
    if (name === '') {
      throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves contains an empty item');
    }
    return name;
  }
  if (isRecord(value)) {
    const fields = ['name', 'id', 'task', 'item', 'unit', 'module', 'component', 'title'];
    for (const field of fields) {
      const fieldValue = value[field];
      if (typeof fieldValue === 'string' && fieldValue.trim() !== '') {
        return fieldValue.trim();
      }
    }
  }
  throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves contains an item without a usable name');
}

function waveNames(value: unknown): string[] {
  let rawItems: unknown[] = [];
  if (Array.isArray(value)) {
    rawItems = value;
  } else if (typeof value === 'string') {
    rawItems = [value];
  } else if (isRecord(value)) {
    const fields = ['items', 'tasks', 'work', 'names'];
    let matched = false;
    for (const field of fields) {
      const fieldValue = value[field];
      if (Array.isArray(fieldValue)) {
        rawItems = fieldValue;
        matched = true;
        break;
      }
      if (typeof fieldValue === 'string' && fieldValue.trim() !== '') {
        rawItems = [fieldValue];
        matched = true;
        break;
      }
    }
    if (!matched) {
      rawItems = [value];
    }
  } else {
    throw codedError('INVALID_BUILD_REQUEST', 'each dependency wave must be an array of items');
  }
  const names: string[] = [];
  const seen = new Set<string>();
  for (const rawItem of rawItems) {
    const name = itemName(rawItem);
    if (!seen.has(name)) {
      seen.add(name);
      names.push(name);
    }
  }
  return names;
}

export async function executeQueueWaveWork(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    throw codedError('INVALID_BUILD_REQUEST', 'input must be an object');
  }
  const rawWaves = input['dependency-waves'];
  if (rawWaves === undefined || rawWaves === null) {
    throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves is missing');
  }
  if (!Array.isArray(rawWaves)) {
    throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves must be an array of waves');
  }
  if (rawWaves.length === 0) {
    throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves must contain at least one wave');
  }
  const waves: string[][] = [];
  for (const rawWave of rawWaves) {
    const names = waveNames(rawWave);
    if (names.length > 0) {
      waves.push(names);
    }
  }
  if (waves.length === 0) {
    throw codedError('INVALID_BUILD_REQUEST', 'dependency-waves contains no items to queue');
  }
  const queueName = 'ui-wave-pool';
  const queuedItems: Array<Record<string, unknown>> = [];
  const waveSummaries: Array<Record<string, unknown>> = [];
  for (let waveIndex = 0; waveIndex < waves.length; waveIndex++) {
    const names = waves[waveIndex]!;
    const dependsOn: string[] = [];
    if (waveIndex > 0) {
      const previousNames = waves[waveIndex - 1]!;
      for (let previousIndex = 0; previousIndex < previousNames.length; previousIndex++) {
        dependsOn.push(`wave-${waveIndex - 1}-${previousIndex}-${slugify(previousNames[previousIndex]!)}`);
      }
    }
    const workItems: Array<Record<string, unknown>> = [];
    for (let itemIndex = 0; itemIndex < names.length; itemIndex++) {
      const name = names[itemIndex]!;
      const item: Record<string, unknown> = {
        id: `wave-${waveIndex}-${itemIndex}-${slugify(name)}`,
        name,
        task: name,
        item: name,
        waveIndex,
        queue: queueName,
        status: 'queued',
        dependsOn: dependsOn.slice(),
        position: queuedItems.length,
      };
      workItems.push(item);
      queuedItems.push(item);
    }
    waveSummaries.push({
      waveIndex,
      id: `wave-${waveIndex}`,
      items: names.slice(),
      queuedCount: names.length,
      dependsOn: dependsOn.slice(),
      work: workItems,
    });
  }
  const waveWork: Record<string, unknown> = {
    queue: queueName,
    totalWaves: waveSummaries.length,
    totalItems: queuedItems.length,
    waves: waveSummaries,
    items: queuedItems.slice(),
  };
  return { 'wave-work': waveWork };
}
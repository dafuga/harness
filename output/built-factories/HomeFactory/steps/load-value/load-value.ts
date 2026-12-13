function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(code: string, message: string): never {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  throw error;
}

function parseCount(value: unknown): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value) || value < 0) {
      return fail('MALFORMED_REQUEST', 'Linked computer count must be a non-negative integer.');
    }
    return value;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return fail('MALFORMED_REQUEST', 'Linked computer count must be a non-negative integer.');
}

function parsePercent(value: unknown, key: string): number {
  let result: number;
  if (typeof value === 'number') {
    result = value;
    const keyLower = key.toLowerCase();
    const isPercentKey = keyLower.includes('percent') || keyLower.includes('percentage');
    if (!isPercentKey && result > 0 && result < 1) {
      result = result * 100;
    }
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    const match = /^(\d+(?:\.\d+)?)\s*%?$/.exec(trimmed);
    if (!match) {
      return fail('MALFORMED_REQUEST', 'Quota remaining must be a number or a percent string.');
    }
    result = Number.parseFloat(match[1]);
  } else {
    return fail('MALFORMED_REQUEST', 'Quota remaining must be a number or a percent string.');
  }
  if (!Number.isFinite(result) || result < 0 || result > 100) {
    return fail('MALFORMED_REQUEST', 'Quota remaining percent must be between 0 and 100.');
  }
  return Math.round(result);
}

function collectRecords(root: Record<string, unknown>): Record<string, unknown>[] {
  const records: Record<string, unknown>[] = [];
  const seen = new Set<Record<string, unknown>>();
  const queue: Record<string, unknown>[] = [root];
  while (queue.length > 0) {
    const current = queue.shift() as Record<string, unknown>;
    if (seen.has(current)) {
      continue;
    }
    seen.add(current);
    records.push(current);
    for (const value of Object.values(current)) {
      if (isRecord(value)) {
        queue.push(value);
      }
    }
  }
  return records;
}

function findLinkedComputerCount(records: Record<string, unknown>[]): number | undefined {
  const numericKeys = ['linkedComputers', 'linkedComputerCount', 'linked_computers', 'computersLinked', 'linkedDeviceCount', 'linkedDevicesCount', 'computerCount'];
  for (const record of records) {
    for (const key of numericKeys) {
      if (key in record && record[key] !== undefined) {
        const value = record[key];
        if (Array.isArray(value)) {
          continue;
        }
        return parseCount(value);
      }
    }
  }
  const arrayKeys = ['linkedComputers', 'computers', 'linkedDevices', 'devices'];
  for (const record of records) {
    for (const key of arrayKeys) {
      if (key in record && Array.isArray(record[key])) {
        const items = record[key] as unknown[];
        const withLinkedFlag = items.filter((item) => isRecord(item) && 'linked' in item);
        if (withLinkedFlag.length > 0) {
          return withLinkedFlag.filter((item) => isRecord(item) && item['linked'] === true).length;
        }
        return items.length;
      }
    }
  }
  return undefined;
}

function findQuotaRemainingPercent(records: Record<string, unknown>[]): number | undefined {
  const percentKeys = ['quotaRemainingPercent', 'quotaRemainingPercentage', 'quotaPercentRemaining', 'quotaRemaining', 'remainingQuotaPercent', 'remainingPercent', 'percentRemaining', 'remainingPercentage', 'percentageRemaining', 'quota_remaining_percent'];
  for (const record of records) {
    for (const key of percentKeys) {
      if (key in record && record[key] !== undefined) {
        return parsePercent(record[key], key);
      }
    }
  }
  for (const record of records) {
    const quota = record['quota'];
    if (isRecord(quota) && 'remaining' in quota && quota['remaining'] !== undefined) {
      return parsePercent(quota['remaining'], 'remaining');
    }
  }
  const usedKeys = ['quotaUsedPercent', 'usedPercent', 'usedPercentage', 'percentUsed'];
  for (const record of records) {
    for (const key of usedKeys) {
      if (key in record && record[key] !== undefined) {
        const used = parsePercent(record[key], key);
        return 100 - used;
      }
    }
    const quota = record['quota'];
    if (isRecord(quota)) {
      for (const key of usedKeys) {
        if (key in quota && quota[key] !== undefined) {
          const used = parsePercent(quota[key], key);
          return 100 - used;
        }
      }
    }
  }
  return undefined;
}

export async function executeLoadValue(input: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (!isRecord(input)) {
    return fail('MALFORMED_REQUEST', 'Input must be an object containing hubHome.');
  }
  const hubHome = input['hubHome'];
  if (hubHome === undefined || hubHome === null) {
    return fail('MISSING_AUTHORIZED_DATA', 'Authorized hub-home data is missing: hubHome is required.');
  }
  if (!isRecord(hubHome)) {
    return fail('MALFORMED_REQUEST', 'hubHome must be an object from the authorized hub-home response.');
  }
  const request = { method: 'GET', path: '/api/hub-home' } as const;
  void request;
  const methodValue = hubHome['method'];
  if (typeof methodValue === 'string' && methodValue.toUpperCase() !== request.method) {
    return fail('MALFORMED_REQUEST', 'hubHome request method must be GET.');
  }
  const pathValue = hubHome['path'] ?? hubHome['url'] ?? hubHome['endpoint'];
  if (typeof pathValue === 'string' && !pathValue.includes('hub-home')) {
    return fail('MALFORMED_REQUEST', 'hubHome request path must target /api/hub-home.');
  }
  if (hubHome['authorized'] === false || hubHome['authorised'] === false) {
    return fail('MISSING_AUTHORIZED_DATA', 'Authorized hub-home data is missing: hubHome is not authorized.');
  }
  const records = collectRecords(hubHome);
  const linkedComputers = findLinkedComputerCount(records);
  const quotaRemainingPercent = findQuotaRemainingPercent(records);
  if (linkedComputers === undefined || quotaRemainingPercent === undefined) {
    return fail('MISSING_AUTHORIZED_DATA', 'Authorized hub-home data is missing linked computer count or quota remaining.');
  }
  return { value: `${linkedComputers} linked computers · ${quotaRemainingPercent}% quota remaining` };
}

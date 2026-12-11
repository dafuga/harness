type CodedError = Error & { code: string };

function coded(code: string, message: string): CodedError {
  const err = new Error(message) as CodedError;
  err.code = code;
  return err;
}

const DECLARED_ERRORS: ReadonlySet<string> = new Set([
  "INVALID_REQUEST",
  "ITEM_NOT_FOUND",
  "CAP_EXCEEDED",
  "MODULE_UNIT_TESTS_FAILED",
  "TEST_FACTORY_FAILED",
]);

export async function executeQueueWaveContracts(
  input: Record<string, unknown>,
  deps: { fs: (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> }
): Promise<Record<string, unknown>> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw coded("INVALID_REQUEST", "input must be an object");
  }
  const dependencyWaves = input["dependency-waves"];
  if (dependencyWaves === undefined) {
    throw coded("INVALID_REQUEST", "dependency-waves is missing");
  }
  if (!Array.isArray(dependencyWaves)) {
    throw coded("INVALID_REQUEST", "dependency-waves must be an array of waves");
  }
  if (dependencyWaves.length === 0) {
    throw coded("INVALID_REQUEST", "dependency-waves must not be empty");
  }
  if (dependencyWaves.length > 100) {
    throw coded("CAP_EXCEEDED", "dependency-waves exceeds the wave cap");
  }
  const normalizedWaves: string[][] = [];
  let totalParts = 0;
  for (let waveIndex = 0; waveIndex < dependencyWaves.length; waveIndex += 1) {
    const wave = dependencyWaves[waveIndex];
    if (!Array.isArray(wave) || wave.length === 0) {
      throw coded("INVALID_REQUEST", "each wave must be a non-empty array of part names");
    }
    if (wave.length > 100) {
      throw coded("CAP_EXCEEDED", "wave exceeds the part cap");
    }
    const parts: string[] = [];
    for (let partIndex = 0; partIndex < wave.length; partIndex += 1) {
      const part = wave[partIndex];
      if (typeof part !== "string" || part.trim().length === 0) {
        throw coded("INVALID_REQUEST", "each part name must be a non-empty string");
      }
      parts.push(part.trim());
    }
    totalParts += parts.length;
    if (totalParts > 1000) {
      throw coded("CAP_EXCEEDED", "dependency-waves exceeds the total part cap");
    }
    normalizedWaves.push(parts);
  }
  const waveContracts = normalizedWaves.map((parts, waveIndex) => {
    const waveId = "wave-" + String(waveIndex);
    const dependsOnWaves: number[] = waveIndex === 0 ? [] : [waveIndex - 1];
    return {
      waveId: waveId,
      waveIndex: waveIndex,
      parts: parts.slice(),
      ...(waveIndex === 0 && { selectedContractId: waveId + ":" + parts[0] }),
      partCount: parts.length,
      contracts: parts.map((part) => ({
        contractId: waveId + ":" + part,
        part: part,
        waveId: waveId,
        waveIndex: waveIndex,
        dependsOnWaves: dependsOnWaves.slice(),
        status: "queued",
      })),
      dependsOnWaves: dependsOnWaves.slice(),
      dependsOn: dependsOnWaves.map((index) => "wave-" + String(index)),
      parallel: true,
      status: "queued",
    };
  });
  const output: Record<string, unknown> = {
    "wave-contracts": waveContracts,
  };
  if (deps && typeof deps.fs === "function") {
    try {
      const reply = await deps.fs("write-build-json", {
        path: "buildfactory/wave-contracts.json",
        content: JSON.stringify(output, null, 2),
        encoding: "utf-8",
      });
      if (reply && typeof reply === "object" && reply["ok"] === false) {
        throw coded("TEST_FACTORY_FAILED", "fs:write-build-json did not confirm the write");
      }
    } catch (err) {
      if (err instanceof Error) {
        const maybeCode = (err as CodedError).code;
        if (typeof maybeCode === "string" && DECLARED_ERRORS.has(maybeCode)) {
          throw err;
        }
        throw coded("TEST_FACTORY_FAILED", "fs:write-build-json failed: " + err.message);
      }
      throw coded("TEST_FACTORY_FAILED", "fs:write-build-json failed");
    }
  }
  return output;
}

export type DependencyCheck = () => Promise<unknown>;

export type ReadinessResult = {
  httpStatus: 200 | 503;
  body: { status: "ok" } | { status: "unavailable"; failed: string[] };
};

export const READINESS_TIMEOUT_MS = 1_500;

export const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function rejectAfter(timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), timeoutMs);
  });
  return { timeout, clear: () => clearTimeout(timer) };
}

async function passesWithin(check: DependencyCheck, timeoutMs: number) {
  const { timeout, clear } = rejectAfter(timeoutMs);
  try {
    await Promise.race([check(), timeout]);
    return true;
  } catch {
    return false;
  } finally {
    clear();
  }
}

export async function checkReadiness(
  checks: Record<string, DependencyCheck>,
  timeoutMs = READINESS_TIMEOUT_MS,
): Promise<ReadinessResult> {
  const entries = Object.entries(checks);
  const outcomes = await Promise.all(
    entries.map(([, check]) => passesWithin(check, timeoutMs)),
  );
  const failed = entries
    .filter((_, index) => !outcomes[index])
    .map(([name]) => name);

  if (failed.length === 0) {
    return { httpStatus: 200, body: { status: "ok" } };
  }
  return { httpStatus: 503, body: { status: "unavailable", failed } };
}

export async function applyResolvedBrowserNavigation(
  resolveTarget: () => Promise<string>,
  apply: (target: string) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) return;
  const target = await resolveTarget();
  if (!signal?.aborted) apply(target);
}

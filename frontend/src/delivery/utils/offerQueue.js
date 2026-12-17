/**
 * Pure helpers for the courier's incoming-offer queue.
 *
 * The Delivery home screen no longer has an inline request list, so every waiting request
 * has to reach the courier through the full-screen offer card. These helpers decide which
 * request is shown next.
 *
 * Rules (verified by offerQueue.test.js):
 *  - only requests with status "requested" are ever presented;
 *  - a request the courier already resolved (accepted, declined or timed out) is never
 *    presented again while the server still lists it;
 *  - a request is never presented twice at the same time - the caller shows one card for
 *    one id;
 *  - once the server stops listing a resolved request, it is forgotten, so a genuine
 *    re-dispatch of that delivery is presented again.
 */

export function pickNextWaitingOffer(available, resolvedIds) {
  if (!Array.isArray(available)) return null;
  return (
    available.find(
      (item) => item && item.id && item.status === "requested" && !resolvedIds.has(item.id)
    ) || null
  );
}

/** Forget resolved ids that the server no longer lists. Returns the pruned ids. */
export function pruneResolvedIds(resolvedIds, available) {
  const listed = new Set((Array.isArray(available) ? available : []).map((item) => item?.id));
  const pruned = [];
  resolvedIds.forEach((id) => {
    if (!listed.has(id)) pruned.push(id);
  });
  pruned.forEach((id) => resolvedIds.delete(id));
  return pruned;
}

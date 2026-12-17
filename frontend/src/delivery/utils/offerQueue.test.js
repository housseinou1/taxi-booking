import { pickNextWaitingOffer, pruneResolvedIds } from "./offerQueue";

const offer = (id, status = "requested") => ({ id, status });

describe("offer queue: no request is lost", () => {
  it("presents a request that was already waiting", () => {
    expect(pickNextWaitingOffer([offer(1)], new Set())).toEqual(offer(1));
  });

  it("presents the next waiting request once the current one is resolved", () => {
    const resolved = new Set();
    const available = [offer(1), offer(2), offer(3)];

    expect(pickNextWaitingOffer(available, resolved).id).toBe(1);
    resolved.add(1); // declined
    expect(pickNextWaitingOffer(available, resolved).id).toBe(2);
    resolved.add(2); // timed out
    expect(pickNextWaitingOffer(available, resolved).id).toBe(3);
    resolved.add(3);
    expect(pickNextWaitingOffer(available, resolved)).toBeNull();
  });

  it("a request pre-empted by a newer one is presented again after the newer one is resolved", () => {
    const resolved = new Set();
    const available = [offer(1), offer(2)];
    // 2 pre-empts 1 on screen but only 2 gets resolved
    resolved.add(2);
    expect(pickNextWaitingOffer(available, resolved).id).toBe(1);
  });

  it("ignores requests that are no longer 'requested' or have no id", () => {
    const available = [offer(1, "accepted"), offer(2, "cancelled"), { status: "requested" }, null, offer(3)];
    expect(pickNextWaitingOffer(available, new Set()).id).toBe(3);
    expect(pickNextWaitingOffer(undefined, new Set())).toBeNull();
    expect(pickNextWaitingOffer([], new Set())).toBeNull();
  });
});

describe("offer queue: no request is duplicated", () => {
  it("never presents a resolved request again while the server still lists it", () => {
    const resolved = new Set([5]);
    const available = [offer(5)];
    for (let i = 0; i < 5; i += 1) {
      expect(pickNextWaitingOffer(available, resolved)).toBeNull();
    }
  });

  it("returns a single request, never a list", () => {
    const next = pickNextWaitingOffer([offer(1), offer(2)], new Set());
    expect(Array.isArray(next)).toBe(false);
    expect(next.id).toBe(1);
  });

  it("repeated polls with the same data do not change the choice", () => {
    const available = [offer(1), offer(2)];
    const resolved = new Set();
    const first = pickNextWaitingOffer(available, resolved);
    const second = pickNextWaitingOffer([...available], resolved);
    expect(second.id).toBe(first.id);
  });
});

describe("offer queue: resolved ids are forgotten once the server drops them", () => {
  it("prunes only ids that are no longer listed", () => {
    const resolved = new Set([1, 2, 3]);
    const pruned = pruneResolvedIds(resolved, [offer(2), offer(4)]);
    expect(pruned.sort()).toEqual([1, 3]);
    expect([...resolved]).toEqual([2]);
  });

  it("a genuine re-dispatch of a resolved delivery is presented again", () => {
    const resolved = new Set([7]);
    // still listed -> stays hidden
    pruneResolvedIds(resolved, [offer(7)]);
    expect(pickNextWaitingOffer([offer(7)], resolved)).toBeNull();
    // server drops it -> forgotten
    pruneResolvedIds(resolved, []);
    // later re-offered -> shown again
    expect(pickNextWaitingOffer([offer(7)], resolved).id).toBe(7);
  });

  it("tolerates a missing list", () => {
    const resolved = new Set([1]);
    expect(pruneResolvedIds(resolved, undefined)).toEqual([1]);
  });
});

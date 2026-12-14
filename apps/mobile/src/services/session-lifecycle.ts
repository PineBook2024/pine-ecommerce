export function createSessionLifecycle(clear: () => void) {
  let token: string | null = null;
  let sellerId: number | null = null;
  let revision = 0;
  return {
    snapshot: () => ({ token, sellerId, revision }),
    replace(next: string | null) {
      revision++;
      clear();
      token = next;
      sellerId = null;
    },
    select(id: number) {
      revision++;
      clear();
      sellerId = id;
    },
    revoke(expected: string | null) {
      if (expected !== token) return false;
      this.replace(null);
      return true;
    },
  };
}

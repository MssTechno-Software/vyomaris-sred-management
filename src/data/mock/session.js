/** Remembers which demo user is signed in. Holds a user id only: no tokens or passwords. */
const KEY = 'vyomaris.sred.session.v1';
let current = null;

export const mockSession = {
  get userId() {
    try { return globalThis.localStorage?.getItem(KEY) ?? current; } catch { return current; }
  },
  start(userId) {
    current = userId;
    try { globalThis.localStorage?.setItem(KEY, userId); } catch { /* session lasts until reload */ }
  },
  end() {
    current = null;
    try { globalThis.localStorage?.removeItem(KEY); } catch { /* nothing stored */ }
  },
};

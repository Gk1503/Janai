// Work that must happen while a session token is still valid, just before signing out (for example the
// staff app removing this phone's push registration). Each hook receives the token being signed out.
const hooks = new Set()

export function onBeforeSignOut(hook) {
  hooks.add(hook)
  return () => hooks.delete(hook)
}

export function runBeforeSignOut(token) {
  for (const hook of hooks) {
    try { hook(token) } catch { /* a hook must never block signing out */ }
  }
}

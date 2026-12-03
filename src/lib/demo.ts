/**
 * One-click demo sign-in. On in local dev; on a deployment only when DEMO_MODE=true is set.
 * It skips the password, so never set DEMO_MODE once the admin is wired to the real backend.
 */
export function demoEnabled() {
  return process.env.NODE_ENV !== 'production' || process.env.DEMO_MODE === 'true';
}

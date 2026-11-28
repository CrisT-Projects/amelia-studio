const EPHEMERAL_KEY = "amelia_ephemeral_session";
const TAB_ALIVE_KEY = "amelia_tab_session_alive";

/**
 * Configures whether the current browser session should persist across
 * browser restarts ("Mantener sesión iniciada") or end once the browser closes.
 */
export function applySessionPersistence(rememberMe: boolean) {
  try {
    if (rememberMe) {
      window.localStorage.removeItem(EPHEMERAL_KEY);
      window.sessionStorage.removeItem(TAB_ALIVE_KEY);
    } else {
      window.localStorage.setItem(EPHEMERAL_KEY, "1");
      window.sessionStorage.setItem(TAB_ALIVE_KEY, "1");
    }
  } catch {
    // Ignore storage errors in restricted browsing contexts
  }
}

export function clearSessionPersistenceFlags() {
  try {
    window.localStorage.removeItem(EPHEMERAL_KEY);
    window.sessionStorage.removeItem(TAB_ALIVE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Returns true if the user previously logged in with "Mantener sesión iniciada"
 * unchecked AND the browser/tab was subsequently closed (clearing sessionStorage).
 */
export function shouldTerminateEphemeralSession(): boolean {
  try {
    return (
      window.localStorage.getItem(EPHEMERAL_KEY) === "1" &&
      !window.sessionStorage.getItem(TAB_ALIVE_KEY)
    );
  } catch {
    return false;
  }
}

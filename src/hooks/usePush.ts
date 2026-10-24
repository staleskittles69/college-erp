import { useCallback, useEffect, useState } from "react";
import { PushState, currentPushState, disablePush, enablePush, syncPush } from "@/lib/push";

const CHANGE_EVENT = "push-state-change";

// The bell switch and the banner both show this, so a change in one tells the other.
function broadcast(state: PushState) {
  window.dispatchEvent(new CustomEvent<PushState>(CHANGE_EVENT, { detail: state }));
}

/** This device's phone-notification state, plus turn on/off. `null` while it's still being checked. */
export function usePush() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    currentPushState().then(setState).catch(() => setState("unsupported"));
    syncPush();
    const onChange = (event: Event) => setState((event as CustomEvent<PushState>).detail);
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, []);

  const turnOn = useCallback(async () => {
    setBusy(true);
    try {
      broadcast(await enablePush());
    } catch {
      broadcast(await currentPushState().catch(() => "off" as const));
    } finally {
      setBusy(false);
    }
  }, []);

  const turnOff = useCallback(async () => {
    setBusy(true);
    await disablePush();
    broadcast(await currentPushState().catch(() => "off" as const));
    setBusy(false);
  }, []);

  return { state, busy, turnOn, turnOff };
}

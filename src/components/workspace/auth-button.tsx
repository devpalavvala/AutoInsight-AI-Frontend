import { useEffect, useState } from "react";
import { LogIn } from "lucide-react";
import { getApiConfig } from "@/lib/api/client";

const AUTH_EVENT = "autointell:auth-changed";

/** Reactive signed-in state — updates when setApiConfig/clearApiConfig run. */
export function useSignedIn(): boolean {
  // Token lives in localStorage — start signed-out so SSR and the first
  // client render match, then sync real state after mount.
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    const update = () => setSignedIn(!!getApiConfig().token);
    update();
    window.addEventListener(AUTH_EVENT, update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener(AUTH_EVENT, update);
      window.removeEventListener("storage", update);
    };
  }, []);
  return signedIn;
}

/** Header auth control: shows "Sign in" only while signed out; renders nothing once authenticated. */
export function AuthButton({ onSignIn }: { onSignIn: () => void }) {
  const signedIn = useSignedIn();
  if (signedIn) return null;
  return (
    <button className="secondary-button" onClick={onSignIn}>
      <LogIn size={16} /> Sign in
    </button>
  );
}

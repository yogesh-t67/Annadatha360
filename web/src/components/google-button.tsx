"use client";

import Script from "next/script";
import { useEffect, useRef, useState } from "react";

import { usePublicConfig } from "@/components/turnstile";

/** Google Identity Services: the official "Continue with Google" button (free, no Google API key needed). */

type GoogleId = {
  initialize: (opts: Record<string, unknown>) => void;
  renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

/** True when the server has a Google client ID (GOOGLE_CLIENT_ID), so the button can be shown. */
export function useGoogleEnabled(): boolean | undefined {
  const config = usePublicConfig();
  return config === undefined ? undefined : !!config.google_client_id;
}

export function GoogleButton({ onCredential, text = "continue_with" }: { onCredential: (credential: string) => void; text?: "continue_with" | "signup_with" }) {
  const clientId = usePublicConfig()?.google_client_id;
  const box = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  const callback = useRef(onCredential);
  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    const id = window.google?.accounts.id;
    if (!clientId || !loaded || !box.current || !id) return;
    id.initialize({
      client_id: clientId,
      callback: (r: { credential: string }) => callback.current(r.credential),
      ux_mode: "popup",
      context: text === "signup_with" ? "signup" : "signin",
    });
    id.renderButton(box.current, {
      type: "standard",
      theme: "outline",
      size: "large",
      shape: "rectangular",
      text,
      logo_alignment: "center",
      width: Math.min(400, box.current.offsetWidth || 400),
    });
  }, [clientId, loaded, text]);

  if (!clientId) return null;
  return (
    <>
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onReady={() => setLoaded(true)} />
      <div ref={box} className="flex min-h-11 w-full justify-center [&_iframe]:!mx-auto" />
    </>
  );
}

/** The "or" line between the Google button and the email form. */
export function OrDivider({ label = "or use your email" }: { label?: string }) {
  return (
    <div className="flex items-center gap-3 text-micro font-medium uppercase tracking-wider text-muted" role="separator">
      <span className="h-px flex-1 bg-line" />
      {label}
      <span className="h-px flex-1 bg-line" />
    </div>
  );
}

/** sessionStorage key: a Google sign-in from Login for someone new, picked up by Register to finish sign-up. */
export const GOOGLE_PENDING_KEY = "a360_google_pending";

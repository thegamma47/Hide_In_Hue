/**
 * New-message notifications: an unread count for the Inbox link and the tab title,
 * a pop-up in the corner when a message arrives, and, if the person turns them on,
 * desktop notifications while the tab is in the background.
 *
 * The app asks the server every few seconds (and right away when the tab comes
 * back into view). Only ids, sender names and times are fetched, never content.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "./api";

const VISIBLE_MS = 8000;
const HIDDEN_MS = 30000;
const TOAST_MS = 8000;
const BASE_TITLE = "Hide In Hue";
const DISMISS_KEY = "hih-desktop-notify-dismissed";

type Toast = { id: string; sender: string };
type NotifyState = {
  unread: number;
  /** Goes up whenever new mail arrives, so the inbox can reload. */
  inboxVersion: number;
  refresh: () => void;
};

const NotifyContext = createContext<NotifyState>({ unread: 0, inboxVersion: 0, refresh: () => {} });
export const useNotify = () => useContext(NotifyContext);

export function NotifyProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [unread, setUnread] = useState(0);
  const [inboxVersion, setInboxVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seen = useRef<Set<string> | null>(null);
  const busy = useRef(false);

  const check = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { count, latest } = await api.unread();
      setUnread(count);
      const fresh = seen.current ? latest.filter((m) => !seen.current!.has(m.id)) : [];
      seen.current = new Set([...(seen.current ?? []), ...latest.map((m) => m.id)]);
      if (fresh.length === 0) return;
      setInboxVersion((v) => v + 1);
      const items = fresh.map((m) => ({ id: m.id, sender: m.sender_name }));
      setToasts((t) => [...items, ...t].slice(0, 3));
      for (const { id } of items) setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), TOAST_MS);
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        for (const { id, sender } of items) {
          const n = new Notification(`New message from ${sender}`, { body: "A picture with a hidden message is waiting in Hide In Hue.", tag: id });
          n.onclick = () => {
            window.focus();
            navigate(`/m/${id}`);
            n.close();
          };
        }
      }
    } catch {
      /* offline or logged out: try again next time */
    } finally {
      busy.current = false;
    }
  }, [navigate]);

  useEffect(() => {
    let timer: number;
    const loop = () => {
      timer = window.setTimeout(async () => {
        await check();
        loop();
      }, document.hidden ? HIDDEN_MS : VISIBLE_MS);
    };
    const onVisible = () => {
      if (!document.hidden) check();
    };
    check();
    loop();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      document.title = BASE_TITLE;
    };
  }, [check]);

  useEffect(() => {
    document.title = unread > 0 ? `(${unread}) ${BASE_TITLE}` : BASE_TITLE;
  }, [unread]);

  return (
    <NotifyContext.Provider value={{ unread, inboxVersion, refresh: check }}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <span>
              New message from <strong>{t.sender}</strong>
            </span>
            <button
              className="button primary small"
              onClick={() => {
                setToasts((all) => all.filter((x) => x.id !== t.id));
                navigate(`/m/${t.id}`);
              }}
            >
              Open
            </button>
            <button className="toast-close" aria-label="Dismiss" onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}>
              ×
            </button>
          </div>
        ))}
      </div>
    </NotifyContext.Provider>
  );
}

/** A one-line offer to turn on desktop notifications, shown until answered or dismissed. */
export function DesktopNotifyOffer() {
  const supported = typeof window !== "undefined" && "Notification" in window;
  const [state, setState] = useState(() => {
    if (!supported) return "hidden";
    let dismissed = false;
    try {
      dismissed = localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      /* storage off */
    }
    return Notification.permission === "default" && !dismissed ? "offer" : "hidden";
  });
  if (state !== "offer") return null;
  const dismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* storage off */
    }
    setState("hidden");
  };
  return (
    <div className="offer">
      <p>Get a notification on this computer when a message arrives, even if this tab is in the background.</p>
      <div className="actions">
        <button className="button primary small" onClick={async () => setState((await Notification.requestPermission()) === "default" ? "offer" : "hidden")}>
          Turn on
        </button>
        <button className="link" onClick={dismiss}>
          Not now
        </button>
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, formatDate, MODE_NAMES, type Message } from "../api";

export function MessageList({ box }: { box: "inbox" | "sent" }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMessages(null);
    (box === "inbox" ? api.inbox() : api.sent()).then(setMessages).catch((e) => setError(e.message));
  }, [box]);

  return (
    <section className="page narrow">
      <h1>{box === "inbox" ? "Inbox" : "Sent"}</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {messages === null && !error && <p className="quiet">Loading…</p>}
      {messages?.length === 0 && (
        <div className="empty">
          {box === "inbox" ? (
            <p>Nothing here yet. When someone hides a message for you, its picture shows up here.</p>
          ) : (
            <p>You haven't sent anything yet.</p>
          )}
          <Link to="/new" className="button primary">New message</Link>
        </div>
      )}
      {messages && messages.length > 0 && (
        <ul className="rows">
          {messages.map((m) => {
            const who = box === "inbox" ? m.sender : m.recipient;
            const unopened = box === "inbox" && !m.opened_at;
            return (
              <li key={m.id}>
                <Link to={`/m/${m.id}`} className={`row ${unopened ? "unopened" : ""}`}>
                  <img src={api.imageUrl(m.id)} alt="" loading="lazy" className="thumb" />
                  <span className="row-main">
                    <span className="row-who">{box === "inbox" ? who.display_name : `To ${who.display_name}`}</span>
                    <span className="row-sub">
                      {MODE_NAMES[m.mode]} picture, {m.width} × {m.height}
                      {box === "sent" && (m.opened_at ? ", opened" : ", not opened yet")}
                    </span>
                  </span>
                  <span className="row-date">{formatDate(m.created_at)}</span>
                  {unopened && <span className="dot" aria-label="Not opened" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

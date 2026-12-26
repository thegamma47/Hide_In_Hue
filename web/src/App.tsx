import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";
import { NotifyProvider, useNotify } from "./notify";
import { Logo } from "./components/Logo";
import { Admin } from "./pages/Admin";
import { Compose } from "./pages/Compose";
import { Local } from "./pages/Local";
import { Landing } from "./pages/Landing";
import { Login } from "./pages/Login";
import { ThemeToggle } from "./components/ThemeToggle";
import { MessageList } from "./pages/MessageList";
import { MessageView } from "./pages/MessageView";
import { OpenImage } from "./pages/OpenImage";
import { Unlock } from "./pages/Unlock";

export function App() {
  const { user, key, loading, signOut } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (loading) return <div className="boot" aria-busy="true" />;
  if (!user) {
    return (
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login mode="login" />} />
        <Route path="/signup" element={<Login mode="signup" />} />
        <Route path="/local/*" element={<Local signedIn={false} />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }
  if (pathname.startsWith("/local")) {
    return (
      <Routes>
        <Route path="/local/*" element={<Local signedIn />} />
      </Routes>
    );
  }

  if (!key) return <Unlock />;

  const logout = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <NotifyProvider>
      <Shell admin={user.role === "admin"} email={user.email} onLogout={logout} />
    </NotifyProvider>
  );
}

function Shell({ admin, email, onLogout }: { admin: boolean; email: string; onLogout: () => void }) {
  const { unread } = useNotify();
  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Hide In Hue, inbox">
          <Logo />
          <span>Hide In Hue</span>
        </NavLink>
        <nav aria-label="Main">
          <NavLink to="/" end aria-label={unread ? `Inbox, ${unread} unread` : "Inbox"}>
            Inbox{unread > 0 && <span className="badge" aria-hidden="true">{unread}</span>}
          </NavLink>
          <NavLink to="/sent">Sent</NavLink>
          <NavLink to="/open">Open an image</NavLink>
          {admin && <NavLink to="/admin">People</NavLink>}
        </nav>
        <div className="topbar-end">
          <ThemeToggle />
          <NavLink to="/new" className="button primary">New message</NavLink>
          <button className="link" onClick={onLogout} title={email}>
            Log out
          </button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<MessageList box="inbox" />} />
          <Route path="/sent" element={<MessageList box="sent" />} />
          <Route path="/new" element={<Compose />} />
          <Route path="/m/:id" element={<MessageView />} />
          <Route path="/open" element={<OpenImage />} />
          <Route path="/admin" element={admin ? <Admin /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

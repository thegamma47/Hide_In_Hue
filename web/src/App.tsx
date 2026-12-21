import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api } from "./api";
import { useAuth } from "./auth";
import { Logo } from "./components/Logo";
import { Admin } from "./pages/Admin";
import { Compose } from "./pages/Compose";
import { Local } from "./pages/Local";
import { Login } from "./pages/Login";
import { MessageList } from "./pages/MessageList";
import { MessageView } from "./pages/MessageView";
import { OpenImage } from "./pages/OpenImage";

export function App() {
  const { user, loading, setUser } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  if (loading) return <div className="boot" aria-busy="true" />;
  if (!user) {
    return (
      <Routes>
        <Route path="/local/*" element={<Local signedIn={false} />} />
        <Route path="*" element={<Login />} />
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

  const logout = async () => {
    await api.logout();
    setUser(null);
    navigate("/");
  };

  return (
    <div className="shell">
      <header className="topbar">
        <NavLink to="/" className="brand" aria-label="Hide In Hue, inbox">
          <Logo />
          <span>Hide In Hue</span>
        </NavLink>
        <nav aria-label="Main">
          <NavLink to="/" end>Inbox</NavLink>
          <NavLink to="/sent">Sent</NavLink>
          <NavLink to="/open">Open an image</NavLink>
          {user.role === "admin" && <NavLink to="/admin">People</NavLink>}
        </nav>
        <div className="topbar-end">
          <NavLink to="/new" className="button primary">New message</NavLink>
          <button className="link" onClick={logout} title={user.email}>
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
          <Route path="/admin" element={user.role === "admin" ? <Admin /> : <Navigate to="/" />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>
    </div>
  );
}

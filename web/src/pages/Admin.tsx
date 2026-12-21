import { useEffect, useState } from "react";
import { api, formatDate, type AdminUser } from "../api";
import { useAuth } from "../auth";

export function Admin() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.users().then(setUsers).catch((e) => setError(e.message));
  }, []);

  const update = async (u: AdminUser, patch: Partial<AdminUser>) => {
    try {
      const next = await api.updateUser(u.id, patch);
      setUsers((list) => list!.map((x) => (x.id === next.id ? next : x)));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <section className="page">
      <h1>People</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {users && (
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Joined</th>
              <th>Role</th>
              <th>Account</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.is_active ? "" : "inactive"}>
                <td>{u.display_name}</td>
                <td>{u.email}</td>
                <td>{formatDate(u.created_at)}</td>
                <td>
                  <select
                    value={u.role}
                    disabled={u.id === me?.id}
                    onChange={(e) => update(u, { role: e.target.value as AdminUser["role"] })}
                    aria-label={`Role for ${u.display_name}`}
                  >
                    <option value="user">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                </td>
                <td>
                  <button className="link" disabled={u.id === me?.id} onClick={() => update(u, { is_active: !u.is_active })}>
                    {u.is_active ? "Turn off" : "Turn on"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

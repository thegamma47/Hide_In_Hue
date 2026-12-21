export type User = { id: string; email: string; display_name: string; role: "user" | "admin" };
export type AdminUser = User & { is_active: boolean; created_at: string };
export type Person = { display_name: string; email: string };
export type Mode = "lsbm" | "stealth" | "qim" | "robust";
export type Message = {
  id: string;
  sender: Person;
  recipient: Person;
  mode: Mode;
  width: number;
  height: number;
  size_bytes: number;
  psnr_db: number;
  ssim: number;
  created_at: string;
  opened_at: string | null;
};
export type ModeCapacity = { mode: Mode; description: string; max_payload_bytes: number; survives_jpeg: boolean };
export type Capacity = { width: number; height: number; modes: ModeCapacity[] };
export type Payload = {
  kind: "text" | "file";
  text: string | null;
  filename: string | null;
  data_base64: string | null;
  size_bytes: number;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { credentials: "same-origin", ...init });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      detail = typeof body.detail === "string" ? body.detail : (body.detail?.[0]?.msg ?? detail);
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, detail);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  me: () => request<User>("/api/auth/me"),
  login: (email: string, password: string) => request<User>("/api/auth/login", json({ email, password })),
  register: (email: string, display_name: string, password: string) =>
    request<User>("/api/auth/register", json({ email, display_name, password })),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  inbox: () => request<Message[]>("/api/messages/inbox"),
  sent: () => request<Message[]>("/api/messages/sent"),
  message: (id: string) => request<Message>(`/api/messages/${id}`),
  imageUrl: (id: string) => `/api/messages/${id}/image`,
  send: (form: FormData) => request<Message>("/api/messages", { method: "POST", body: form }),
  extract: (id: string, passphrase: string) => request<Payload>(`/api/messages/${id}/extract`, json({ passphrase })),
  remove: (id: string) => request<void>(`/api/messages/${id}`, { method: "DELETE" }),

  capacity: (image: File) => {
    const f = new FormData();
    f.append("image", image);
    return request<Capacity>("/api/tools/capacity", { method: "POST", body: f });
  },
  extractUpload: (image: File, passphrase: string) => {
    const f = new FormData();
    f.append("image", image);
    f.append("passphrase", passphrase);
    return request<Payload>("/api/tools/extract", { method: "POST", body: f });
  },

  users: () => request<AdminUser[]>("/api/admin/users"),
  updateUser: (id: string, patch: Partial<Pick<AdminUser, "is_active" | "role">>) =>
    request<AdminUser>(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
};

export const MODE_NAMES: Record<Mode, string> = {
  lsbm: "Most space",
  stealth: "Hardest to detect",
  qim: "Brightness",
  robust: "Survives JPEG",
};

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} bytes`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function downloadBase64(data: string, filename: string) {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type User = {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  public_key: string | null;
  key_box: string | null;
};
export type AdminUser = Omit<User, "public_key" | "key_box"> & { is_active: boolean; created_at: string };
export type Keys = { public_key: string; key_box: string };
export type PublicKey = { display_name: string; email: string; public_key: string };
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
  recipient_box: string | null;
  sender_box: string | null;
  has_passphrase: boolean;
};

/** The one-time key of a message, sealed for its two people. */
export type Boxes = { recipient_box: string; sender_box: string };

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
  /** Whether this account still logs in with the plain password (made before end-to-end keys). */
  prelogin: (email: string) => request<{ legacy: boolean }>("/api/auth/prelogin", json({ email })),
  login: (email: string, password: string) => request<User>("/api/auth/login", json({ email, password })),
  register: (email: string, display_name: string, password: string, keys: Keys) =>
    request<User>("/api/auth/register", json({ email, display_name, password, keys })),
  upgrade: (current_password: string, new_password: string, keys: Keys) =>
    request<User>("/api/auth/upgrade", json({ current_password, new_password, keys })),
  publicKey: (email: string) => request<PublicKey>(`/api/users/key?email=${encodeURIComponent(email)}`),
  logout: () => request<void>("/api/auth/logout", { method: "POST" }),

  inbox: () => request<Message[]>("/api/messages/inbox"),
  sent: () => request<Message[]>("/api/messages/sent"),
  unread: () =>
    request<{ count: number; latest: { id: string; sender_name: string; created_at: string }[] }>("/api/messages/unread"),
  message: (id: string) => request<Message>(`/api/messages/${id}`),
  imageUrl: (id: string) => `/api/messages/${id}/image`,
  image: async (id: string) => {
    const res = await fetch(`/api/messages/${id}/image`, { credentials: "same-origin" });
    if (!res.ok) throw new ApiError(res.status, "Could not load the picture.");
    return res.blob();
  },
  /** Deliver a picture the browser has already hidden an encrypted message in. */
  upload: (png: Blob, to: string, mode: Mode, psnr: number, ssim: number, boxes: Boxes | null, hasPassphrase: boolean) => {
    const f = new FormData();
    if (boxes) {
      f.append("recipient_box", boxes.recipient_box);
      f.append("sender_box", boxes.sender_box);
    }
    f.append("has_passphrase", String(hasPassphrase));
    f.append("image", png, "hidden.png");
    f.append("recipient_email", to);
    f.append("mode", mode);
    f.append("psnr_db", String(Math.min(psnr, 99)));
    f.append("ssim", String(ssim));
    return request<Message>("/api/messages/upload", { method: "POST", body: f });
  },
  markOpened: (id: string) => request<void>(`/api/messages/${id}/opened`, { method: "POST" }),
  remove: (id: string) => request<void>(`/api/messages/${id}`, { method: "DELETE" }),

  users: () => request<AdminUser[]>("/api/admin/users"),
  updateUser: (id: string, patch: Partial<Pick<AdminUser, "is_active" | "role">>) =>
    request<AdminUser>(`/api/admin/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }),
};

export const MODE_NAMES: Record<Mode, string> = {
  lsbm: "Standard",
  stealth: "Hard to detect",
  qim: "Brightness only",
  robust: "Survives sharing",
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

export function download(data: Blob | Uint8Array, filename: string) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data as BlobPart]));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

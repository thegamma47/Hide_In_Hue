/** Promise API over the engine worker, for the React pages. */
import type { Progress } from "./core";
import type { Payload } from "./framing";
import type { ModeName } from "./modes";
import type { Hidden, Loaded, Opened, Reply, Request } from "./worker";

export type { Hidden, Loaded, Opened, Payload, ModeName };
export type Stage = Parameters<Progress>[0];

export class EngineError extends Error {
  constructor(message: string, public kind: "capacity" | "nothing" | "other") {
    super(message);
  }
}

type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void; onStage?: (s: Stage) => void };
type Op = Request extends infer R ? (R extends unknown ? Omit<R, "id"> : never) : never;

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const r = e.data;
      const p = pending.get(r.id);
      if (!p) return;
      if ("progress" in r) return p.onStage?.(r.progress);
      pending.delete(r.id);
      if ("error" in r) p.reject(new EngineError(r.error, r.kind));
      else p.resolve(r.ok);
    };
  }
  return worker;
}

function call<T>(req: Op, onStage?: (s: Stage) => void): Promise<T> {
  const id = nextId++;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject, onStage });
    getWorker().postMessage({ ...req, id });
  });
}

export const engine = {
  /** Decode a cover picture (scaled down if very large) and report how much each mode holds. */
  load: (file: Blob) => call<Loaded>({ op: "load", file }),
  /** Encrypt and hide in the last loaded cover. Returns a PNG. */
  hide: (payload: Payload, passphrase: string, mode: ModeName, onStage?: (s: Stage) => void) =>
    call<Hidden>({ op: "hide", payload, passphrase, mode }, onStage),
  /** Find and decrypt a message in a picture. */
  open: (file: Blob, passphrase: string, mode?: ModeName, onStage?: (s: Stage) => void) =>
    call<Opened>({ op: "open", file, passphrase, mode }, onStage),
  /** Argon2id (64 MiB, 3 passes), off the main thread. */
  argon2: (password: string, salt: Uint8Array) => call<Uint8Array>({ op: "argon2", password, salt }),
};

export const STAGE_TEXT: Record<Stage, string> = {
  key: "Preparing the key…",
  order: "Choosing where to hide…",
  hide: "Hiding…",
  check: "Checking the picture…",
  search: "Looking for a message…",
};

declare module "express-session" {
  import type { RequestHandler } from "express";

  export interface SessionData {
    userId?: string;
    authVersion?: number;
    csrfToken?: string;
  }

  export interface Session extends SessionData {
    id: string;
    regenerate(callback: (error?: Error) => void): void;
    destroy(callback: (error?: Error) => void): void;
    save(callback: (error?: Error) => void): void;
  }

  export class Store {
    get(sid: string, callback: (error?: unknown, session?: SessionData | null) => void): void;
    set(sid: string, session: SessionData, callback?: (error?: unknown) => void): void;
    destroy(sid: string, callback?: (error?: unknown) => void): void;
  }

  export class MemoryStore extends Store {}

  export interface CookieOptions {
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: boolean | "lax" | "strict" | "none";
    path?: string;
    maxAge?: number;
  }

  export interface SessionOptions {
    store?: Store;
    secret: string;
    name?: string;
    resave?: boolean;
    saveUninitialized?: boolean;
    rolling?: boolean;
    cookie?: CookieOptions;
  }

  interface SessionMiddleware {
    (options: SessionOptions): RequestHandler;
    Store: typeof Store;
    MemoryStore: typeof MemoryStore;
  }

  const session: SessionMiddleware;
  export default session;
}

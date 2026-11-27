// バックエンド API の薄いクライアント。型はバックエンドの JSON に合わせている。

export type ItemStatus = "draft" | "on_sale" | "trading" | "sold" | "hidden";

export interface ItemSummary {
  id: string;
  title: string;
  price: number;
  status: ItemStatus;
  thumbnail: string;
  likeCount: number;
  createdAt: string;
}

export interface Item {
  id: string;
  sellerId: string;
  categoryId: string;
  title: string;
  description: string;
  price: number;
  condition: string;
  status: ItemStatus;
  campus?: string;
  courseCode?: string;
  likeCount: number;
  images: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  parentId?: string;
  name: string;
  sortOrder: number;
}

export interface User {
  id: string;
  nickname: string;
  campus?: string;
  bio?: string;
  createdAt: string;
}

export type Condition = "new" | "like_new" | "good" | "fair" | "poor" | "bad";
export type Campus = "" | "komaba" | "hongo" | "kashiwa";

export interface NewItem {
  categoryId: string;
  title: string;
  description: string;
  price: number;
  condition: Condition;
  campus: Campus;
  courseCode: string;
  images: string[];
}

export interface ItemsPage {
  items: ItemSummary[];
  nextCursor?: string;
}

export interface Transaction {
  id: string;
  itemId: string;
  buyerId: string;
  sellerId: string;
  price: number;
  status: "paid" | "handed_over" | "buyer_reviewed" | "completed" | "canceled";
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly field?: string,
  ) {
    super(`${status} ${code}`);
  }
}

const BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "http://localhost:8080";

/** ログイン中なら ID トークンを返す関数（auth.ts が登録する）。 */
let tokenProvider: () => Promise<string | null> = async () => null;
export function setTokenProvider(fn: () => Promise<string | null>) {
  tokenProvider = fn;
}

async function headersFor(hasBody: boolean): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  const token = await tokenProvider();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (hasBody) headers["Content-Type"] = "application/json";
  return headers;
}

async function toApiError(res: Response): Promise<ApiError> {
  let code = "error";
  let field: string | undefined;
  try {
    const b = (await res.json()) as { error?: string; field?: string };
    code = b.error ?? code;
    field = b.field;
  } catch {
    /* 本文が JSON でない */
  }
  return new ApiError(res.status, code, field);
}

/** SSE を返すエンドポイント用。成功なら本文のストリームを返す。 */
export async function requestStream(
  path: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<ReadableStream<Uint8Array>> {
  const res = await fetch(BASE + path, {
    method: "POST",
    headers: { ...(await headersFor(true)), Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
    credentials: "omit",
  });
  if (!res.ok || !res.body) throw await toApiError(res);
  return res.body;
}

export async function request<T>(
  path: string,
  init: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const headers = await headersFor(init.body !== undefined);
  const res = await fetch(BASE + path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal, // 画面を離れたら通信を中断する（溜めない）
    credentials: "omit", // Cookie を送らない（CSRF が成立しない構成）
  });
  if (!res.ok) throw await toApiError(res);
  return (await res.json()) as T;
}

export const api = {
  categories: (signal?: AbortSignal) => request<{ categories: Category[] }>("/api/v1/categories", { signal }),
  items: (params: { cursor?: string; q?: string; category?: string } = {}, signal?: AbortSignal) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) qs.set(k, v);
    const s = qs.toString();
    return request<ItemsPage>(`/api/v1/items${s ? `?${s}` : ""}`, { signal });
  },
  item: (id: string, signal?: AbortSignal) => request<Item>(`/api/v1/items/${encodeURIComponent(id)}`, { signal }),
  /** 登録済みなら本人、未登録なら null。 */
  me: async (signal?: AbortSignal): Promise<User | null> => {
    try {
      return await request<User>("/api/v1/users/me", { signal });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && e.code === "registration required") return null;
      throw e;
    }
  },
  register: (body: { nickname: string; campus: Campus }) =>
    request<User>("/api/v1/users/me", { method: "POST", body }),
  createItem: (body: NewItem) => request<Item>("/api/v1/items", { method: "POST", body }),
  purchase: (id: string) =>
    request<Transaction>(`/api/v1/items/${encodeURIComponent(id)}/purchase`, { method: "POST" }),
};

export function apiOrigin(): string {
  return new URL(BASE).origin;
}

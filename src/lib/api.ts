// バックエンド API の薄いクライアント。型はバックエンドの JSON に合わせている。
import { currentLang } from "./i18n";

export type ItemStatus = "draft" | "on_sale" | "trading" | "sold" | "hidden";

export interface ItemSummary {
  id: string;
  title: string;
  price: number;
  status: ItemStatus;
  thumbnail: string;
  likeCount: number;
  createdAt: string;
  /** オークションなら true。endsAt は終了時刻、bidCount は入札数 */
  auction?: boolean;
  endsAt?: string;
  bidCount?: number;
}

export type SaleType = "fixed" | "auction";

/** オークションの状態。price（商品の価格）が今の最高額 */
export interface Auction {
  startPrice: number;
  endsAt: string;
  bidCount: number;
  topBidderId?: string;
  ended: boolean;
  minNextBid: number;
}

export interface Bid {
  id: string;
  amount: number;
  createdAt: string;
  /** 入札者の名前の頭1文字＋伏せ字 */
  bidder: string;
  mine: boolean;
}

/** 出品できるオークションの期間（分） */
export const AUCTION_MINUTES = [10, 60, 1440, 4320, 10080] as const;

export type Item = {
  id: string;
  /** 画面が英語のときの訳（商品名・説明）。title・description は出品者が書いた元の文のまま */
  translation?: { lang: string; title: string; description: string };
  /** 訳がまだ間に合っていない（少し待って取り直すと translation が入る） */
  translating?: boolean;
  sellerId: string;
  categoryId: string;
  title: string;
  description: string;
  price: number;
  condition: string;
  status: ItemStatus;
  likeCount: number;
  images: string[];
  /** 一覧用の小さい画像（無ければ一覧は images[0]） */
  thumbnail?: string;
  saleType?: SaleType;
  auction?: Auction;
  /** 出品者が付けたタグ（書いたまま） */
  tags?: string[];
  createdAt: string;
  updatedAt: string;
} & Shipping;

/** 配送の取り決め（出品者が出品のときに決める）。以前の商品はサーバーが既定値で返す。 */
export type ShippingPayer = "seller" | "buyer";
export type ShippingMethod = "anonymous" | "post" | "courier" | "undecided";
export interface Shipping {
  shippingPayer?: ShippingPayer;
  shippingMethod?: ShippingMethod;
}

export interface ShippingAddress {
  name: string;
  postalCode: string;
  prefecture: string;
  address: string;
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
  bio?: string;
  avatarUrl?: string;
  createdAt: string;
}

export interface Profile extends User {
  comments: number; // 受け取った取引コメントの数
  sold: number;
  onSale: number;
  followers: number; // フォローされている人数
  following: number; // フォローしている人数
}

export interface ReceivedReview {
  id: string;
  comment: string;
  reviewerId: string;
  reviewerNickname: string;
  itemTitle: string;
  as: "buyer" | "seller";
  createdAt: string;
}

export type Condition = "new" | "like_new" | "good" | "fair" | "poor" | "bad";

export interface NewItem {
  categoryId: string;
  title: string;
  description: string;
  price: number;
  condition: Condition;
  images: string[];
  thumbnail?: string;
  shippingPayer: ShippingPayer;
  shippingMethod: ShippingMethod;
  /** 省略時は定額。auction のときは auctionMinutes が必要（price は開始価格） */
  saleType?: SaleType;
  auctionMinutes?: number;
  /** タグ（最大10個・各20文字）。編集で省略すると今のまま */
  tags?: string[];
}

/** 似た商品。reason は選んだ理由（tag: タグが近い / category: 同じカテゴリ） */
export type SimilarItem = ItemSummary & { reason: "tag" | "category" };

export interface TagCount {
  label: string;
  count: number;
}

/** タグの上限（バックエンドの domain.MaxTags / MaxTagRunes と同じ） */
export const TAG_LIMITS = { max: 10, runes: 20 } as const;

/** 値下げ交渉の提案。action は買い手なら propose / wait、売り手なら accept / counter / decline / wait */
export interface NegotiationAdvice {
  action: "propose" | "accept" | "counter" | "decline" | "wait";
  price: number;
  offer: number;
  message: string;
  reason: string;
  market?: { low: number; high: number; price: number; sources: { title: string; url: string }[] };
}

/** 独自モデルの推論結果。available=false はモデルに無いカテゴリ */
export interface MLEstimate {
  available: boolean;
  category?: string;
  probability?: number;
  curve?: { price: number; probability: number }[];
  auc?: number;
  prior?: number;
  priceCheck?: { anomaly: boolean; direction?: "low" | "high"; tier: number; tiers: number; typicalJPY: [number, number] };
}

export interface Recommendations {
  basis: "personal" | "popular";
  items: (ItemSummary & { because?: string })[];
}

export interface ConversationSummary {
  id: string;
  itemId: string;
  itemTitle: string;
  itemThumbnail: string;
  otherId: string;
  otherNickname: string;
  role: "buyer" | "seller";
  lastMessage: string;
  lastMessageAt: string;
  unread: boolean;
}

export interface Conversation {
  id: string;
  itemId: string;
  buyerId: string;
  sellerId: string;
  lastMessage: string;
  lastMessageAt: string;
  createdAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  createdAt: string;
}

export interface ConversationView {
  conversation: Conversation;
  role: "buyer" | "seller";
  messages: Message[];
  /** 相手が最後に読んだ時刻（これ以前に自分が送ったものは既読） */
  partnerReadAt?: string;
  /** 相手のオンライン表示 */
  partner?: Presence;
}

export interface Presence {
  online: boolean;
  lastSeenAt?: string;
}

/** 値下げ交渉の案。kind は bold（強気）・balanced（バランス）・safe（確実）。probability は成功率の目安（0〜1） */
export interface PlanOption {
  /** 買い手: bold・balanced・safe。売り手: keep（価格を守る）・small（少しだけ譲る）・final（最終ライン）・raise（値上げ。相場が出品価格より高いときだけ） */
  kind: "bold" | "balanced" | "safe" | "keep" | "small" | "final" | "raise";
  price: number;
  probability: number;
  message: string;
}

export interface AppMarket {
  basis: "similar" | "category";
  count: number;
  soldCount: number;
  low: number;
  median: number;
  high: number;
  samples: ItemSummary[];
}

export interface NegotiationPlan {
  role: Role;
  listPrice: number;
  offer: number;
  reference: number;
  appMarket: AppMarket;
  market?: {
    low: number;
    high: number;
    price: number;
    reason: string;
    sources: { title: string; url: string }[];
    /** サイトごとのいちばん安い価格（安い順。検索で見つけた目安で、送料は含まない） */
    sites?: { name: string; min: number }[];
  };
  options: PlanOption[];
  reason: string;
  ai: boolean;
}

export interface ChatTurn {
  id?: string;
  role: "user" | "ai";
  text: string;
  createdAt?: string;
}

export type TxStatus = Transaction["status"];
export type Role = "buyer" | "seller";

export interface Review {
  id: string;
  transactionId: string;
  reviewerId: string;
  revieweeId: string;
  rating?: number; // 古いデータだけ
  comment: string;
  createdAt: string;
}

export interface TransactionView {
  transaction: Transaction & { createdAt: string; updatedAt: string };
  role: Role;
  waitingOn?: Role;
  itemTitle: string;
  itemThumbnail: string;
  otherId: string;
  otherNickname: string;
  reviews: Review[];
}

export interface TransactionSummary {
  id: string;
  itemId: string;
  itemTitle: string;
  itemThumbnail: string;
  otherId: string;
  otherNickname: string;
  role: Role;
  price: number;
  status: TxStatus;
  updatedAt: string;
}

export interface LikeState {
  liked: boolean;
  likeCount: number;
}

export interface Comment {
  id: string;
  itemId: string;
  userId: string;
  nickname: string;
  body: string;
  createdAt: string;
}

export type NotificationType =
  | "like" | "comment" | "purchase" | "review" | "cancel" | "shipped" | "received"
  | "hidden" // 自分の出品が、複数の人からの通報で非公開になった
  | "price_drop" // いいねした商品が値下げされた
  | "new_item" // フォローしている人が出品した
  | "bid" // 自分のオークションに入札があった
  | "outbid" // 自分より高い入札があった
  | "auction_won" // 落札した
  | "auction_sold" // 自分のオークションが落札された
  | "auction_unsold"; // 自分のオークションが入札なしで終わった

export interface Notification {
  id: string;
  type: NotificationType;
  itemId?: string;
  itemTitle?: string;
  actorId?: string;
  actorNickname?: string;
  transactionId?: string;
  /** 値下げのお知らせの新しい価格と元の価格 */
  price?: number;
  prevPrice?: number;
  read: boolean;
  createdAt: string;
}

export type ReportReason = "prohibited" | "counterfeit" | "fraud" | "inappropriate" | "harassment" | "other";

export interface ReportInput {
  targetType: "item" | "user";
  targetId: string;
  reason: ReportReason;
  detail: string;
}

export interface BlockedUser {
  id: string;
  nickname: string;
  avatarUrl?: string;
  blockedAt: string;
}

export interface FollowedUser {
  id: string;
  nickname: string;
  avatarUrl?: string;
  onSale: number; // 相手がいま出品中の数
  followedAt: string;
}

export interface Badges {
  unreadMessages: number;
  myTurn: number;
  notifications: number;
}

export interface SearchIntent {
  query: string;
  categoryId: string;
  minPrice: number;
  maxPrice: number;
  onSale: boolean;
  /** AI を使えず、文をそのまま検索語にした */
  fallback?: boolean;
}

export interface ItemCheck {
  level: "ok" | "caution" | "ng";
  reasons: string[];
  ai: boolean;
}

export interface ItemsPage {
  items: ItemSummary[];
  nextCursor?: string;
}

/** cash・app は以前の画面（手渡し）の値。表示のためだけに残す */
export type PaymentMethod = "card" | "convenience" | "carrier" | "bank" | "cash" | "app";

export interface PurchaseInput {
  paymentMethod: PaymentMethod;
  shippingAddress: ShippingAddress;
  /** 画面に出していた価格。サーバーの価格と違えば 409 price_changed で止まる */
  expectedPrice?: number;
}

export interface Transaction {
  id: string;
  itemId: string;
  buyerId: string;
  sellerId: string;
  price: number;
  paymentMethod?: PaymentMethod | "";
  shippingMethod?: ShippingMethod | "";
  /** 配送先。匿名配送では出品者には返らない（addressHidden） */
  shippingAddress?: ShippingAddress;
  addressHidden?: boolean;
  /** 以前の画面（手渡し）の受け取り場所 */
  deliveryPlace?: string;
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
/** いまの ID トークン（WebSocket の最初の1通で送る）。ログインしていなければ null */
export const idToken = () => tokenProvider();

async function headersFor(hasBody: boolean, auth = true, write = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  // ID トークンと App Check のトークンは並行して取る（直列に待たない）
  const [token, appCheck] = await Promise.all([
    auth ? tokenProvider() : null,
    // 読み取り（GET）には付けない。サーバーも GET は確かめない（初回表示で reCAPTCHA を読まないため）
    write ? import("./appcheck").then((m) => m.appCheckToken()) : null,
  ]);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (appCheck) headers["X-Firebase-AppCheck"] = appCheck;
  if (hasBody) headers["Content-Type"] = "application/json";
  // AI の答えを画面の言語で返してもらう（書き込みだけ。読み取りのキャッシュは言語で分けない）。
  // 日本語の画面でも明示する: 付けないとブラウザの言語（英語の OS なら en）が送られ、答えが英語になる
  if (write) headers["Accept-Language"] = currentLang() === "en" ? "en" : "ja";
  if (write && token) lastWriteHeaders = { ...headers };
  return headers;
}

// 直近の書き込みで使った認証の見出し。ページを閉じる瞬間は非同期にトークンを取れないので、これを使う
let lastWriteHeaders: Record<string, string> | null = null;

/** ページを閉じる・移るときの「オフライン」（keepalive で、ページが消えても届ける）。 */
export function sendOfflineOnUnload() {
  if (!lastWriteHeaders) return;
  try {
    void fetch(BASE + "/api/v1/users/me/offline", { method: "POST", headers: lastWriteHeaders, keepalive: true, credentials: "omit" }).catch(() => {});
  } catch {
    /* 閉じる途中で送れなくても、期限切れでオフラインになる */
  }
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
    headers: { ...(await headersFor(true, true, true)), Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
    credentials: "omit",
  });
  if (!res.ok || !res.body) throw await toApiError(res);
  return res.body;
}

export async function request<T>(
  path: string,
  init: {
    method?: string;
    body?: unknown;
    signal?: AbortSignal;
    /**
     * false なら ID トークンを付けない。誰でも見られる GET（商品・カテゴリ）はトークン不要で、
     * 付けるとブラウザが URL ごとに CORS の事前確認（OPTIONS）を挟み、往復が1回増える。
     */
    auth?: boolean;
    headers?: Record<string, string>;
  } = {},
): Promise<T> {
  const method = init.method ?? "GET";
  // 画面が英語なら、読み取りで商品名・説明の訳ももらう（URL が変わるので、日本語の答えと混ざらない）
  if (method === "GET" && currentLang() === "en") path += (path.includes("?") ? "&" : "?") + "lang=en";
  const headers = { ...(await headersFor(init.body !== undefined, init.auth ?? true, method !== "GET")), ...init.headers };
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal, // 画面を離れたら通信を中断する（溜めない）
    credentials: "omit", // Cookie を送らない（CSRF が成立しない構成）
  });
  if (!res.ok) throw await toApiError(res);
  if (res.status === 204) return undefined as T; // 本文なし（取り下げなど）
  return (await res.json()) as T;
}

export const api = {
  categories: (signal?: AbortSignal) => request<{ categories: Category[] }>("/api/v1/categories", { signal, auth: false }),
  items: (query: string, signal?: AbortSignal) =>
    request<ItemsPage>(`/api/v1/items${query ? `?${query}` : ""}`, { signal, auth: false }),
  item: (id: string, signal?: AbortSignal) =>
    request<Item>(`/api/v1/items/${encodeURIComponent(id)}`, { signal, auth: false }),
  /** 登録済みなら本人、未登録なら null。 */
  me: async (signal?: AbortSignal): Promise<User | null> => {
    try {
      return await request<User>("/api/v1/users/me", { signal });
    } catch (e) {
      if (e instanceof ApiError && e.status === 403 && e.code === "registration required") return null;
      throw e;
    }
  },
  register: (body: { nickname: string }) =>
    request<User>("/api/v1/users/me", { method: "POST", body }),
  badges: (signal?: AbortSignal) => request<Badges>("/api/v1/users/me/badges", { signal }),
  user: (id: string, signal?: AbortSignal) =>
    request<Profile>(`/api/v1/users/${encodeURIComponent(id)}`, { signal, auth: false }),
  userItems: (id: string, signal?: AbortSignal) =>
    request<ItemsPage>(`/api/v1/users/${encodeURIComponent(id)}/items`, { signal, auth: false }).then((r) => r.items),
  userReviews: (id: string, signal?: AbortSignal) =>
    request<{ reviews: ReceivedReview[] }>(`/api/v1/users/${encodeURIComponent(id)}/reviews`, { signal, auth: false }).then((r) => r.reviews),
  updateProfile: (body: { nickname: string; bio: string; avatarUrl: string }) =>
    request<User>("/api/v1/users/me", { method: "PATCH", body }),
  startConversation: (itemId: string) => request<Conversation>("/api/v1/conversations", { method: "POST", body: { itemId } }),
  conversations: (signal?: AbortSignal) =>
    request<{ conversations: ConversationSummary[] }>("/api/v1/conversations", { signal }).then((r) => r.conversations),
  // 起点は URL ではなくヘッダーで送る。URL が毎回変わると事前確認のキャッシュが効かず、
  // 新着確認のたびに OPTIONS の往復が増えるため（URL を固定すれば2時間に1回で済む）
  messages: (id: string, after: string | undefined, signal?: AbortSignal) =>
    request<ConversationView>(`/api/v1/conversations/${encodeURIComponent(id)}/messages`, {
      signal,
      headers: after ? { "X-After": after } : {},
    }),
  /** 値下げ交渉の相談（AI）。自分の立場で次の一手を提案する */
  negotiation: (id: string) =>
    request<NegotiationAdvice>(`/api/v1/conversations/${encodeURIComponent(id)}/negotiation`, { method: "POST" }),
  /** 値下げ交渉の3つの案（このアプリの相場・ほかのサイトの相場・成功率つき） */
  negotiationPlan: (id: string) =>
    request<NegotiationPlan>(`/api/v1/conversations/${encodeURIComponent(id)}/negotiation/plan`, { method: "POST" }),
  /** AI との相談。質問だけを送る（それまでの履歴はサーバーが持っていて AI に渡す）。返り値は保存された質問と答え */
  negotiationChat: (id: string, text: string, plan: Pick<PlanOption, "kind" | "price" | "probability">[]) =>
    request<{ reply: string; turns: ChatTurn[] }>(`/api/v1/conversations/${encodeURIComponent(id)}/negotiation/chat`, { method: "POST", body: { text, plan } }),
  /** 本人の相談の履歴（相手には見えない） */
  negotiationHistory: (id: string, signal?: AbortSignal) =>
    request<{ turns: ChatTurn[] }>(`/api/v1/conversations/${encodeURIComponent(id)}/negotiation/chat`, { signal }).then((r) => r.turns),
  clearNegotiationHistory: (id: string) => request<void>(`/api/v1/conversations/${encodeURIComponent(id)}/negotiation/chat`, { method: "DELETE" }),
  /** 画面を閉じた・別のタブに移った（すぐオフライン表示にする） */
  offline: () => request<void>("/api/v1/users/me/offline", { method: "POST" }),
  /** 画面を開いている（間引かずにすぐオンライン。開いている間は30秒ごとに送る） */
  online: () => request<void>("/api/v1/users/me/online", { method: "POST" }),
  sendMessage: (id: string, body: string) =>
    request<Message>(`/api/v1/conversations/${encodeURIComponent(id)}/messages`, { method: "POST", body: { body } }),
  updateItem: (id: string, body: NewItem) =>
    request<Item>(`/api/v1/items/${encodeURIComponent(id)}`, { method: "PATCH", body }),
  /** 出品者が価格だけを変える（値上げもできる）。expectedPrice は画面に出していた価格（違えば 409 price_changed） */
  changePrice: (id: string, price: number, expectedPrice: number) =>
    request<Item>(`/api/v1/items/${encodeURIComponent(id)}/price`, { method: "PUT", body: { price, expectedPrice } }),
  hideItem: (id: string) => request<void>(`/api/v1/items/${encodeURIComponent(id)}`, { method: "DELETE" }),
  report: (body: ReportInput) => request<{ reported: boolean }>("/api/v1/reports", { method: "POST", body }),
  blockState: (id: string, signal?: AbortSignal) =>
    request<{ blocked: boolean }>(`/api/v1/users/${encodeURIComponent(id)}/block`, { signal }).then((r) => r.blocked),
  setBlock: (id: string, on: boolean) =>
    request<{ blocked: boolean }>(`/api/v1/users/${encodeURIComponent(id)}/block`, { method: on ? "PUT" : "DELETE" }).then((r) => r.blocked),
  myBlocks: (signal?: AbortSignal) => request<{ users: BlockedUser[] }>("/api/v1/users/me/blocks", { signal }).then((r) => r.users),
  followState: (id: string, signal?: AbortSignal) =>
    request<{ following: boolean }>(`/api/v1/users/${encodeURIComponent(id)}/follow`, { signal }).then((r) => r.following),
  setFollow: (id: string, on: boolean) =>
    request<{ following: boolean }>(`/api/v1/users/${encodeURIComponent(id)}/follow`, { method: on ? "PUT" : "DELETE" }).then(
      (r) => r.following,
    ),
  myFollowing: (signal?: AbortSignal) =>
    request<{ users: FollowedUser[] }>("/api/v1/users/me/following", { signal }).then((r) => r.users),
  myItems: (signal?: AbortSignal) => request<ItemsPage>("/api/v1/users/me/items", { signal }).then((r) => r.items),
  createItem: (body: NewItem) => request<Item>("/api/v1/items", { method: "POST", body }),
  transaction: (id: string, signal?: AbortSignal) =>
    request<TransactionView>(`/api/v1/transactions/${encodeURIComponent(id)}`, { signal }),
  transactions: (role: "buying" | "selling", signal?: AbortSignal) =>
    request<{ transactions: TransactionSummary[] }>(`/api/v1/transactions?role=${role}`, { signal }).then((r) => r.transactions),
  act: (id: string, action: "handover" | "cancel" | "complete") =>
    request<Transaction>(`/api/v1/transactions/${encodeURIComponent(id)}/${action}`, { method: "POST" }),
  commentTransaction: (id: string, comment: string) =>
    request<Review>(`/api/v1/transactions/${encodeURIComponent(id)}/comment`, { method: "POST", body: { comment } }),
  transactionConversation: (id: string) =>
    request<Conversation>(`/api/v1/transactions/${encodeURIComponent(id)}/conversation`, { method: "POST" }),
  likeState: (id: string, signal?: AbortSignal) =>
    request<LikeState>(`/api/v1/items/${encodeURIComponent(id)}/like`, { signal }),
  setLike: (id: string, on: boolean) =>
    request<LikeState>(`/api/v1/items/${encodeURIComponent(id)}/like`, { method: on ? "PUT" : "DELETE" }),
  likedItems: (signal?: AbortSignal) => request<ItemsPage>("/api/v1/users/me/likes", { signal }).then((r) => r.items),
  comments: (id: string, signal?: AbortSignal) =>
    request<{ comments: Comment[] }>(`/api/v1/items/${encodeURIComponent(id)}/comments`, { signal, auth: false }).then((r) => r.comments),
  addComment: (id: string, body: string) =>
    request<Comment>(`/api/v1/items/${encodeURIComponent(id)}/comments`, { method: "POST", body: { body } }),
  deleteComment: (id: string) => request<void>(`/api/v1/comments/${encodeURIComponent(id)}`, { method: "DELETE" }),
  notifications: (signal?: AbortSignal) =>
    request<{ notifications: Notification[] }>("/api/v1/notifications", { signal }).then((r) => r.notifications),
  readNotifications: () => request<void>("/api/v1/notifications/read", { method: "POST" }),
  /** 似た商品（購入後・商品ページの下の「こちらもおすすめ」）。ログインは任意 */
  similar: (id: string, signal?: AbortSignal) =>
    request<{ items: SimilarItem[] }>(`/api/v1/items/${encodeURIComponent(id)}/similar`, { signal }).then((r) => r.items),
  /** タグの入力補完・人気のタグ（表記ゆれはサーバーがそろえる） */
  tags: (q: string, signal?: AbortSignal) =>
    request<{ tags: TagCount[] }>(`/api/v1/tags?${new URLSearchParams({ q })}`, { signal, auth: false }).then((r) => r.tags),
  /** AI のタグ提案。tags は付け済みのタグ（同じものは返らない） */
  aiTags: (body: { title: string; description: string; categoryId: string; images: string[]; tags: string[] }, signal?: AbortSignal) =>
    request<{ tags: string[] }>("/api/v1/ai/tags", { method: "POST", body, signal }).then((r) => r.tags),
  aiSearch: (text: string, signal?: AbortSignal) => request<SearchIntent>("/api/v1/ai/search", { method: "POST", body: { text }, signal }),
  /** 出品前チェック。images（最初の2枚）があれば写真と説明・状態の食い違いも見る */
  checkItem: (
    body: { title: string; description: string; categoryId: string; condition: string; price: number; images: string[] },
    signal?: AbortSignal,
  ) =>
    request<ItemCheck>("/api/v1/ai/item-check", { method: "POST", body, signal }),
  /** 最後に使った配送先（購入画面に最初から入れておく）。まだ無ければ null */
  /** 独自モデル（MerRec で学習）の推論: 売れやすさと価格の確認。ログイン不要 */
  mlEstimate: (q: { categoryId: string; condition: string; price: number; shippingPayer: string }, signal?: AbortSignal) =>
    request<MLEstimate>(`/api/v1/ml/estimate?${new URLSearchParams({ ...q, price: String(q.price) })}`, { signal, auth: false }),
  /** おすすめ（ログインは任意）。basis が personal なら手がかりから、popular ならいいねの多い順 */
  recommendations: (signal?: AbortSignal) => request<Recommendations>("/api/v1/recommendations", { signal }),
  myAddress: (signal?: AbortSignal) =>
    request<{ address: ShippingAddress | null }>("/api/v1/users/me/address", { signal }).then((r) => r.address),
  /** 入札（ログイン必須）。返り値は入札後の商品 */
  placeBid: (id: string, amount: number) =>
    request<Item>(`/api/v1/items/${encodeURIComponent(id)}/bids`, { method: "POST", body: { amount } }),
  /** 入札の履歴（高い順・最大20件） */
  listBids: (id: string, signal?: AbortSignal) =>
    request<{ bids: Bid[] }>(`/api/v1/items/${encodeURIComponent(id)}/bids`, { signal }).then((r) => r.bids),
  purchase: (id: string, body: PurchaseInput) =>
    request<Transaction>(`/api/v1/items/${encodeURIComponent(id)}/purchase`, { method: "POST", body }),
};

export interface PerfStat {
  name: string;
  count: number;
  p50: number;
  p75: number;
  p95: number;
}

export const perfSummary = (signal?: AbortSignal) =>
  request<{ windowDays: number; stats: PerfStat[] }>("/api/v1/perf/summary", { signal, auth: false });

export function apiOrigin(): string {
  return new URL(BASE).origin;
}

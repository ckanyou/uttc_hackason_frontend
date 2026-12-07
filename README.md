# uttc_hackason_frontend

UTTC10期ハッカソンのフリマアプリ「レスバフリマ」のフロントエンド（React + TypeScript + Vite）。
独自の強みは **速さ**（目標は「阿部寛のホームページ」並みの画面遷移）と **セキュリティ**。

## 動かす

```sh
npm install
cp .env.example .env.local
npm run dev            # http://localhost:5173
```

バックエンドは `uttc_hackason_backend` で `make run-mem`（DB 不要・デモデータ入り）。
`.env.local` に Firebase の設定（`VITE_FIREBASE_*`）が無ければ開発用ログイン（好きな ID を入れるだけ）、
あれば Google ログインになります。開発用ログインはバックエンドのメモリモードでだけ通ります。

| コマンド | 内容 |
| --- | --- |
| `npm run lint` / `npm run typecheck` / `npm test` | ESLint・型検査・Vitest |
| `npm run build` → `npm run size` | 本番ビルドと、初回に読む量の予算チェック（`scripts/size.mjs`） |
| `npm run build:e2e` → `npm run test:roundtrip` | 実際の Chrome で「一覧→詳細→戻る」を200往復し、重くならないか検査 |

## 速さの仕組み

- **最初の描画に追加リクエスト不要**: 必要な CSS は `index.html` に埋め込み、Web フォントは使わない（システムフォント）
- **画面ごとに JS を分割**し、リンクに触れた時点で JS とデータを先読み（TanStack Router の `preload: "intent"`）
- **一覧で見えていた情報を詳細の初期表示に流用**（詳細データの到着を待たずに描画）
- 一度見た画面は 30 秒間は通信せずに即表示、5 分使わないデータは捨てる（TanStack Query）
- 画像は最初の4枚だけ優先読み込み、残りは遅延読み込み。幅・高さを指定してレイアウトのずれを防ぐ
- ハッシュ付きの静的ファイルは1年キャッシュ（`vercel.json`）
- **Firebase（約40KB）は初回表示に含めない**: 前回ログインしていた人は起動直後に、それ以外の人はログイン画面を開いたときに読み込む。商品を見るだけの人は一度も読み込まない
- **出品画像は選んだ瞬間に縮小してアップロード開始**: 長辺1280pxの WebP（数MBの写真が100〜300KB程度に）にしてから送るので、フォームを書いている間に送信が終わる
- 画面遷移の時間を計測して直近100件を保持（`src/lib/perf.ts`、のちに性能ダッシュボードへ送信）

### 速さの計測画面（/perf）と、阿部寛のページとの比較

- 本番の `/perf`（フッターの「速さの計測」）に、実際に使った人のブラウザで測った値を表示する
  （画面遷移・TTFB・FCP・LCP・API の処理時間・AI の最初の文字・DM の送信。この端末の値と全員の直近7日）
- 送るのは「名前・ミリ秒・画面の種類（/items/$id）」だけ。画面が隠れる瞬間に `sendBeacon` でまとめて送る
- 阿部寛のホームページと同じ条件で測り比べるには、手元の PC で:

```sh
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
APP_URL=https://uttc-hackason-frontend.vercel.app node e2e/compare.mjs
```

### 計測結果（2026-11-18、ローカルの本番ビルド・モック API）

| 指標 | 値 | 目標 |
| --- | --- | --- |
| 初回 HTML（インライン CSS 込み） | 1.6 KB | — |
| 初回に読む JS 合計 | 約 105 KB（gzip、2026-11-27） | 100 KB（**未達**: Preact への切替を検証予定。CI の上限は暫定 110 KB） |
| 画面遷移（クリック→詳細の描画、200往復） | 中央値 約 32 ms / p95 約 46 ms | 100 ms 未満 |
| 200往復後の DOM ノード・イベントリスナー | 増減 0 | 初回比 +10% 以内 |
| 200往復後のアプリのヒープ | +7%（後半100往復は +1.5%） | +10% 以内 |

### 行き来しても重くならない仕組み

- データキャッシュは 5 分で破棄、一覧の「もっと見る」は保持ページ数に上限（`maxPages: 3`）
- 画面を離れたら通信を中断（`AbortSignal`）、購読やイベント登録は必ず解除
- スクロール位置の記録キーをパスにして、記録数が遷移回数に比例して増えないようにした
  （TanStack Router の既定は遷移ごとに新しいキーで記録し続ける。`e2e/roundtrip.mjs` で検出）
- CI の `roundtrip` ジョブで、200往復後の DOM・リスナー・ヒープ・遷移時間の増加を毎回検査
  （ヒープは V8 の JIT コードを除いた「アプリのデータ」で測る。JIT コードは最適化に伴って正常に増えるため）

## セキュリティの仕組み

- `vercel.json` で CSP（外部スクリプト禁止、画像は自分と Firebase Storage のみ）、HSTS、`X-Frame-Options: DENY` など
- API には Cookie を送らない（`credentials: "omit"`）。認証は `Authorization: Bearer` のみ → CSRF が成立しない
- `dangerouslySetInnerHTML` と `eval` を ESLint で禁止。画像 URL は `https:` のものだけ描画
- ソースマップを本番に出さない
- ログインは Google（パスワードをこのサイトで扱わない）。ログイン後の戻り先はサイト内のパスだけ許す（オープンリダイレクト対策）
- 画像は送る前にブラウザ内で描き直すので、写真の位置情報（EXIF）は Storage に残らない
- Firebase の SDK は必要な部品（`@firebase/app`・`auth`・`storage`）だけを入れる。まとめ版の `firebase` は使わない Firestore 経由で脆弱性のある gRPC を引き込むため
- Firebase App Check（任意）: `VITE_APPCHECK_SITE_KEY` を入れると、書き込みと AI のリクエストに `X-Firebase-AppCheck` を付ける。GET には付けず、reCAPTCHA は初回表示では読まない（最初の書き込み・AI のとき、またはログイン後の空き時間に読む）。取れなければ3秒で諦めて送る。手順はバックエンドの README「App Check の入れ方」
- CI で `npm audit`（High 以上で失敗）、gitleaks（CodeQL は非公開リポジトリでは有料機能のため外している）

## デプロイ（Vercel）

1. Vercel で GitHub の `uttc_hackason_frontend` をインポート（Framework: Vite。設定はそのままで可）
2. Environment Variables に `VITE_API_BASE_URL`（Cloud Run の URL）を登録（App Check を使うなら `VITE_APPCHECK_SITE_KEY` も）
3. 以後は PR ごとにプレビュー URL、`main` へのマージで本番に自動デプロイ
4. バックエンドの `ALLOWED_ORIGINS` に本番 URL とプレビュー URL のパターンを登録する

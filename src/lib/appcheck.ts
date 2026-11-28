// Firebase App Check。書き込みと AI のリクエストに「本物の画面から来た」証明（トークン）を付ける。
//
// 速さのための工夫:
// - 初回表示では読まない。最初に書き込み・AI を使うとき（またはログイン後の空き時間）に読み込む
// - トークンは SDK が期限前に自動で更新する。取得は通常キャッシュから即返る
// - 取れなくても（reCAPTCHA が読めない・遅い）待ちすぎない。3秒で諦めてトークンなしで送る
//   （サーバーが monitor なら通り、enforce なら 401 になる）

const env = import.meta.env;
const siteKey = env.VITE_APPCHECK_SITE_KEY as string | undefined;
/** サイトキーと Firebase の設定があるときだけ有効（開発・テストでは何もしない）。 */
export const appCheckEnabled = Boolean(siteKey && env.VITE_FIREBASE_API_KEY);

let init: Promise<() => Promise<string>> | null = null;

function load(): Promise<() => Promise<string>> {
  init ??= (async () => {
    const [{ app }, ac] = await Promise.all([import("./firebase-app"), import("@firebase/app-check")]);
    // 既定は reCAPTCHA Enterprise（Google Cloud のキー。月1万回まで無料）。新しい v3（クラシック）のキーは
    // 2024年から作れないため。古い v3 のキーを使うときだけ VITE_APPCHECK_PROVIDER=v3
    const provider =
      env.VITE_APPCHECK_PROVIDER === "v3" ? new ac.ReCaptchaV3Provider(siteKey!) : new ac.ReCaptchaEnterpriseProvider(siteKey!);
    const inst = ac.initializeAppCheck(app, { provider, isTokenAutoRefreshEnabled: true });
    return async () => (await ac.getToken(inst, false)).token;
  })();
  init.catch(() => {
    init = null; // 読み込みに失敗したら次回やり直す
  });
  return init;
}

/** トークン。無効・失敗・3秒超なら null。 */
export async function appCheckToken(): Promise<string | null> {
  if (!appCheckEnabled) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      load().then((get) => get()),
      new Promise<null>((r) => {
        timer = setTimeout(() => r(null), 3000);
      }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** ログインした人は書き込む可能性が高いので、画面が空いたときに先に準備しておく（初回表示は邪魔しない）。 */
export function warmAppCheck(): void {
  if (!appCheckEnabled) return;
  const run = () => void load().catch(() => undefined);
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 5000 });
  else setTimeout(run, 2000);
}

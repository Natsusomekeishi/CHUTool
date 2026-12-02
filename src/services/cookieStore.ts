type CookieManagerModule = {
  clearAllStores: () => Promise<boolean>;
};

/**
 * 清空 WebView 的登录状态（Cookie）。
 *
 * iOS 有两套存储：`NSHTTPCookieStorage`（原生网络）和 `WKHTTPCookieStore`（WebView 用的），
 * `clearAllStores()` 会把两套都清掉；Android 上 WebView 与原生共用同一个 CookieManager。
 *
 * ⚠️ 这个库是**原生模块**（TurboModule），import 时就会 `TurboModuleRegistry.getEnforcing`
 * 取原生实现 —— 在 Expo Go / 没重新打包的旧包里会直接抛错，把整个 App 带崩。
 * 所以这里改成「用到时才动态加载 + 全程 try/catch」：拿不到原生模块就返回 false，
 * 至少不影响启动和其它功能。
 */
let loader: Promise<CookieManagerModule | null> | null = null;

function loadCookieManager(): Promise<CookieManagerModule | null> {
  if (!loader) {
    loader = import('@preeternal/react-native-cookie-manager')
      .then((mod) => {
        const candidate = mod as unknown as { default?: CookieManagerModule };
        return candidate.default ?? (mod as unknown as CookieManagerModule);
      })
      .catch(() => null);
  }
  return loader;
}

export async function clearWebViewCookies(): Promise<boolean> {
  try {
    const manager = await loadCookieManager();
    if (!manager?.clearAllStores) return false;
    await manager.clearAllStores();
    return true;
  } catch {
    return false;
  }
}

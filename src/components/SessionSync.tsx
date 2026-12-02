import { Platform, StyleSheet, View } from 'react-native';
import { useEffect, useRef } from 'react';
import { WebView } from 'react-native-webview';

import { EAMS_BASE } from '../services/casClient';
import { buildSessionScript, createPageCollector, type VerifiedPages } from '../services/webviewSync';
import { useCampus } from '../state/CampusContext';

/**
 * 隐藏的「会话 WebView」。
 *
 * 用户在登录页手动登录过一次之后，Cookie 就留在 WebView 的原生 Cookie 库里，
 * 之后所有同步（手动 / 凌晨自动）都复用这个会话 —— 不再反复走账号密码登录，
 * 也就不会频繁触发学校的风控。
 *
 * 会话失效时会回报 `not-logged-in`：手动同步直接弹登录页，自动同步则提示并推送通知。
 */
export function SessionSync() {
  const campus = useCampus();
  const task = campus.webTask;
  const request = campus.syncRequest;
  /** 页面是逐片回传的，这里累加成完整页面集 */
  const collectorRef = useRef(createPageCollector());

  // 每次新的同步请求都从空集合开始
  const requestId = request?.id;
  useEffect(() => {
    collectorRef.current.reset();
  }, [requestId]);

  if (Platform.OS === 'web') return null;

  /** 通用任务：脚本自己 postMessage 回来（`__webTask` 标记） */
  if (task) {
    return (
      <View style={styles.host} pointerEvents="none" accessibilityElementsHidden>
        <WebView
          key={task.id}
          source={{ uri: task.url }}
          originWhitelist={['http://*', 'https://*']}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          javaScriptEnabled
          domStorageEnabled
          setSupportMultipleWindows={false}
          mixedContentMode="always"
          injectedJavaScript={task.script}
          onMessage={(event) => {
            try {
              const payload = JSON.parse(event.nativeEvent.data) as {
                ok?: boolean;
                data?: string;
                error?: string;
              };
              campus.finishWebTask({
                ok: Boolean(payload.ok),
                data: payload.data,
                error: payload.error,
              });
            } catch {
              campus.finishWebTask({ ok: false, error: 'parse' });
            }
          }}
          onError={() => campus.finishWebTask({ ok: false, error: 'network' })}
          onHttpError={() => campus.finishWebTask({ ok: false, error: 'network' })}
          style={styles.web}
        />
      </View>
    );
  }

  if (!request) return null;

  const finish = (payload: { ok: true; pages: VerifiedPages } | { ok: false; error: string }) => {
    void campus.finishSessionSync(payload);
  };

  return (
    <View style={styles.host} pointerEvents="none" accessibilityElementsHidden>
      <WebView
        key={request.id}
        source={{ uri: `${EAMS_BASE}/home.action` }}
        originWhitelist={['http://*', 'https://*']}
        sharedCookiesEnabled
        thirdPartyCookiesEnabled
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        mixedContentMode="always"
        injectedJavaScript={buildSessionScript()}
        onMessage={(event) => {
          const progress = collectorRef.current.push(event.nativeEvent.data);
          if (progress.status === 'pending') return;
          if (progress.status === 'error') {
            finish({ ok: false, error: progress.error });
            return;
          }
          finish({ ok: true, pages: progress.pages });
        }}
        onError={() => finish({ ok: false, error: 'network' })}
        onHttpError={() => finish({ ok: false, error: 'network' })}
        style={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // 尺寸为 0 的 WebView 在 Android 上可能不加载，这里给 1×1 并移出屏幕
  host: {
    position: 'absolute',
    left: -9999,
    top: -9999,
    width: 1,
    height: 1,
    opacity: 0,
    overflow: 'hidden',
  },
  web: {
    width: 1,
    height: 1,
  },
});

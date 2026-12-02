import { Ionicons } from '@expo/vector-icons';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { WebView } from 'react-native-webview';

import { Sheet } from './Sheet';
import { CAS_LOGIN_URL } from '../services/casClient';
import {
  buildFetchScript,
  buildSyncScript,
  createPageCollector,
  isInsideEams,
  SYNC_PAGE_COUNT,
  type VerifiedPages,
} from '../services/webviewSync';
import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, radius, spacing, type Palette } from '../theme';

type Phase = 'login' | 'syncing' | 'failed';

/** 首次使用时的教学提示（清缓存后也会回到这一版） */
const TUTORIAL = '1. 请输入学号与密码，建议勾选「7 天免登录」\n2. 登录后如果没自动读取，点右边「读取信息」';

/**
 * 「同步数据」弹层：上半部分提示，下半部分就是学校的信息门户登录页。
 *
 * 登录成功后页面自己抓取只读数据（同源 fetch，Cookie 自动带上）交给 App；
 * 没自动触发时，用户也可以点右上角的「读取信息」手动读一次。
 * `experienced` 为真（已经登录过）时才会显示真正的错误文案。
 */
export function WebLoginSheet({
  visible,
  onClose,
  onPages,
  experienced = false,
}: {
  visible: boolean;
  onClose: () => void;
  onPages: (pages: VerifiedPages) => void;
  /** 之前已经成功登录并同步过：这时失败才是真的出错，需要提示重新登录 */
  experienced?: boolean;
}) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { height: windowHeight } = useWindowDimensions();

  const [phase, setPhase] = useState<Phase>('login');
  const [message, setMessage] = useState('');  /** 一次验证只接受一份结果，避免多页跳转导致重复提交 */
  const handledRef = useRef(false);
  const webRef = useRef<ComponentRef<typeof WebView>>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 逐页收到的 HTML（大页面分片回传，避免卡住 UI） */
  const collectorRef = useRef(createPageCollector());
  const [loadedCount, setLoadedCount] = useState(0);

  /** 小屏手机上别把整个弹层铺满，留出标题与提示的位置 */
  const webHeight = Math.round(Math.min(540, Math.max(320, windowHeight * 0.52)));

  /** 抓页超时：每收到一片就重新计时，避免网络慢时误判 */
  const armTimeout = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      if (handledRef.current) return;
      setPhase('failed');
      setMessage(
        experienced
          ? '读取超时，可能是登录已过期，请重新输一次账号密码'
          : '还没读到数据，确认已经登录后再点一次「读取信息」'
      );
    }, 20000);
  };

  const stopTimeout = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const script = useMemo(() => buildSyncScript(), []);

  /** 失败文案：第一次用只是「还没读到」，登录过之后才算真的出错 */
  const failureText = experienced
    ? '读取失败，可能是登录已过期，请重新输一次账号密码'
    : '还没读到数据，确认已经登录后再点一次「读取信息」';

  if (Platform.OS === 'web') {
    return (
      <Sheet visible={visible} title="同步数据" onClose={onClose}>
        <View style={styles.hintBox}>
          <Ionicons name="phone-portrait-outline" size={22} color={colors.secondaryLabel} />
          <Text style={styles.hintText}>
            网页预览里无法嵌入学校的登录页。请在手机上打开 App 登录一次；或者先在浏览器登录教务系统，再回到 App 重试。
          </Text>
        </View>
      </Sheet>
    );
  }

  /** 手动兜底：已经登录过但没自动触发时，点「读取信息」立即读一遍 */
  const readNow = () => {
    handledRef.current = false;
    collectorRef.current.reset();
    setLoadedCount(0);
    setMessage('');
    setPhase('syncing');
    armTimeout();
    webRef.current?.injectJavaScript(buildFetchScript());
  };

  /** 关掉就重置，下次打开还能重新走一遍 */
  const close = () => {
    handledRef.current = false;
    collectorRef.current.reset();
    setLoadedCount(0);
    stopTimeout();
    setPhase('login');
    setMessage('');
    onClose();
  };

  const handleMessage = (raw: string) => {
    if (handledRef.current) return;
    const progress = collectorRef.current.push(raw);
    if (progress.status === 'error') {
      stopTimeout();
      setPhase('failed');
      setMessage(failureText);
      return;
    }
    if (progress.status === 'pending') {
      // 收到一片就重新计时，网络慢也不至于误超时
      setLoadedCount(progress.count);
      armTimeout();
      return;
    }
    handledRef.current = true;
    stopTimeout();
    setPhase('login');
    onPages(progress.pages);
  };

  return (
    <Sheet visible={visible} title="同步数据" onClose={close} maxHeight="92%">
      <View style={styles.bar}>
        <Text style={styles.barText}>
          {phase === 'syncing'
            ? `正在读取教务数据…${loadedCount > 0 ? `（${loadedCount}/${SYNC_PAGE_COUNT}）` : ''}`
            : phase === 'failed' && experienced
              ? message || '读取失败，可能是登录已过期，请重新输一次账号密码'
              : TUTORIAL}
        </Text>
        {phase === 'syncing' ? <ActivityIndicator size="small" color={colors.blue} /> : null}
        {phase !== 'syncing' ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={phase === 'failed' && experienced ? '重新读取' : '读取信息'}
            onPress={readNow}
            style={({ pressed }) => [styles.retry, pressed && styles.pressed]}
          >
            <Text style={styles.retryText}>
              {phase === 'failed' && experienced ? '重新读取' : '读取信息'}
            </Text>
          </Pressable>
        ) : null}
      </View>

      {/* 只在弹层打开时挂载：关掉就彻底卸载 WebView，避免它在后台继续加载 / 占资源 */}
      <View style={[styles.webWrap, { height: webHeight }]}>
        {visible ? (
          <WebView
            ref={webRef}
            source={{ uri: CAS_LOGIN_URL }}
            originWhitelist={['http://*', 'https://*']}
            sharedCookiesEnabled
            thirdPartyCookiesEnabled
            domStorageEnabled
            javaScriptEnabled
            setSupportMultipleWindows={false}
            // 学校站点是 http，部分 Android WebView 默认会拦混合内容
            mixedContentMode="always"
            // Android 上 WebView 处在于层叠 / 动画容器里时，不开硬件层容易白屏或点不动
            androidLayerType="hardware"
            injectedJavaScript={script}
            onNavigationStateChange={(state) => {
              if (handledRef.current) return;
              // 只有真的进了教务系统才开始「读取中」，还在登录页就保持提示文案
              if (isInsideEams(state.url)) {
                setPhase('syncing');
                armTimeout();
              }
            }}
            onMessage={(event) => handleMessage(event.nativeEvent.data)}
            startInLoadingState
            renderLoading={() => (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.blue} />
              </View>
            )}
            style={styles.web}
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      paddingBottom: spacing.s,
      marginBottom: spacing.s,
    },
    barText: {
      flex: 1,
      fontSize: font.caption,
      lineHeight: 17,
      color: colors.secondaryLabel,
    },
    retry: {
      paddingHorizontal: spacing.m,
      paddingVertical: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.blueSoft,
    },
    retryText: {
      fontSize: font.caption,
      fontWeight: '600',
      color: colors.blue,
    },
    pressed: {
      opacity: 0.6,
    },
    webWrap: {
      borderRadius: radius.group,
      overflow: 'hidden',
      backgroundColor: colors.card,
    },
    web: {
      flex: 1,
      backgroundColor: colors.card,
    },
    loading: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.card,
    },
    hintBox: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.m,
      padding: spacing.l,
      backgroundColor: colors.card,
      borderRadius: radius.group,
    },
    hintText: {
      flex: 1,
      fontSize: font.footnote,
      lineHeight: 20,
      color: colors.secondaryLabel,
    },
  });

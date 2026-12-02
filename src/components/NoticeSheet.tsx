import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import { AlertDialog } from './AlertDialog';
import { Sheet } from './Sheet';
import {
  PORTAL_NOTICE_URL,
  buildNoticeDetailScript,
  buildNoticeListScript,
  parseNoticeDetail,
  parseNoticePage,
  type NoticeDetail,
  type PortalNotice,
} from '../services/portalApi';
import { useCampus } from '../state/CampusContext';
import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, hairline, radius, spacing, type Palette } from '../theme';

const PAGE_SIZE = 20;
/** 两次请求之间留点间隔，避免被门户限流 */
const GAP_MS = 350;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 学校通知（信息门户 → 通知公告）。
 *
 * 实时读取：每次打开都重新请求第一页，不做本地缓存。
 * 请求跑在门户域的隐藏 WebView 里，复用统一身份认证的会话。
 *
 * 搜索走**服务端**：`querySetting=[{name:'GGBT',value:关键词,builder:'include'}]`
 * （`include` 就是「包含」，等价于模糊搜索；实测「建筑」能查出 101 条），
 * 所以只翻页读命中结果，不会把整个公告库拉下来。
 */
export function NoticeSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const campus = useCampus();

  const [rows, setRows] = useState<PortalNotice[]>([]);
  const [total, setTotal] = useState(0);
  const [pageNo, setPageNo] = useState(1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loginTipOpen, setLoginTipOpen] = useState(false);

  /** 输入框里的词 */
  const [keyword, setKeyword] = useState('');
  /** 当前列表对应的搜索词（空 = 全部） */
  const [applied, setApplied] = useState('');

  /** 打开的那条通知（null = 看列表） */
  const [opened, setOpened] = useState<PortalNotice | null>(null);
  const [detail, setDetail] = useState<NoticeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const startedRef = useRef(false);
  const lastCallRef = useRef(0);

  const errorText = (code: string) => {
    if (code === 'login') return '门户会话已失效，请重新登录一次信息门户。';
    if (code === 'web') return '网页预览里没法复用登录状态，请在手机上使用。';
    if (code === 'busy') return '上一次请求还没结束，稍等一下。';
    if (code === 'timeout') return '门户响应超时，请检查网络后再试。';
    if (code === 'parse') return '接口返回的内容看不懂，学校可能改版了。';
    if (code === 'empty') return '这条通知已经不存在了。';
    return '读取通知失败，请稍后再试。';
  };

  /** 拉一页（带节流），失败返回 null */
  const fetchPage = async (page: number, search: string) => {
    const wait = GAP_MS - (Date.now() - lastCallRef.current);
    if (wait > 0) await sleep(wait);
    lastCallRef.current = Date.now();

    const result = await campus.runWebTask(
      buildNoticeListScript(page, PAGE_SIZE, search),
      25000,
      PORTAL_NOTICE_URL
    );
    if (!result.ok) {
      setError(errorText(result.error));
      if (result.error === 'login') setLoginTipOpen(true);
      return null;
    }
    return parseNoticePage(result.data);
  };

  /** 首屏 / 搜索 / 刷新 */
  const load = async (search: string) => {
    if (!campus.isLoggedIn) {
      setLoginTipOpen(true);
      return;
    }
    setLoading(true);
    setError(null);
    const page = await fetchPage(1, search);
    setLoading(false);
    if (!page) return;
    setRows(page.rows);
    setTotal(page.total);
    setPageNo(1);
    setApplied(search);
  };

  const loadMore = async () => {
    setLoadingMore(true);
    const page = await fetchPage(pageNo + 1, applied);
    setLoadingMore(false);
    if (!page) return;
    setTotal(page.total);
    setPageNo(pageNo + 1);
    setRows((prev) => {
      const seen = new Set(prev.map((row) => row.id || row.title));
      return [...prev, ...page.rows.filter((row) => !seen.has(row.id || row.title))];
    });
  };

  const submitSearch = () => {
    const next = keyword.trim();
    if (next === applied) return;
    void load(next);
  };

  const clearSearch = () => {
    setKeyword('');
    if (applied) void load('');
  };

  const openDetail = async (row: PortalNotice) => {
    setOpened(row);
    setDetail(null);
    setDetailLoading(true);

    const result = await campus.runWebTask(
      buildNoticeDetailScript(row.id),
      25000,
      PORTAL_NOTICE_URL
    );
    setDetailLoading(false);

    if (!result.ok) {
      setOpened(null);
      setError(errorText(result.error));
      return;
    }
    try {
      setDetail(parseNoticeDetail(result.data));
    } catch {
      setOpened(null);
      setError(errorText('parse'));
    }
  };

  useEffect(() => {
    if (!visible) {
      startedRef.current = false;
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;
    void load('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const hasMore = pageNo * PAGE_SIZE < total;
  const busy = loading || loadingMore;

  return (
    <Sheet
      visible={visible}
      title={opened ? '通知详情' : '学校通知'}
      onClose={onClose}
      maxHeight="92%"
    >
      {opened ? (
        <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="返回通知列表"
            onPress={() => {
              setOpened(null);
              setDetail(null);
            }}
            style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={15} color={colors.blue} />
            <Text style={styles.backText}>返回列表</Text>
          </Pressable>

          <Text style={styles.detailTitle}>{opened.title}</Text>
          <Text style={styles.detailMeta}>
            {[opened.dept, opened.publisher, opened.publishedAt].filter(Boolean).join(' · ')}
          </Text>

          {detailLoading ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.blue} />
              <Text style={styles.loadingText}>正在读取正文…</Text>
            </View>
          ) : (
            <Text style={styles.detailBody} selectable>
              {detail?.content || '（这条通知没有正文）'}
            </Text>
          )}
        </ScrollView>
      ) : (
        <>
          <View style={styles.searchRow}>
            <View style={styles.searchBar}>
              <Ionicons name="search" size={15} color={colors.tertiaryLabel} />
              <TextInput
                value={keyword}
                onChangeText={setKeyword}
                onSubmitEditing={submitSearch}
                placeholder="搜索公告标题"
                placeholderTextColor={colors.tertiaryLabel}
                style={styles.searchInput}
                returnKeyType="search"
                autoCorrect={false}
                editable={!busy}
                accessibilityLabel="搜索通知"
              />
              {keyword ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="清除搜索"
                  hitSlop={8}
                  disabled={busy}
                  onPress={clearSearch}
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Ionicons name="close-circle" size={16} color={colors.tertiaryLabel} />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="搜索"
              disabled={busy}
              onPress={submitSearch}
              style={({ pressed }) => [
                styles.searchButton,
                (pressed || busy) && styles.pressed,
                busy && styles.searchButtonDisabled,
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.searchButtonText}>搜索</Text>
              )}
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={15} color={colors.red} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            {loading ? (
              <View style={styles.loading}>
                <ActivityIndicator color={colors.blue} />
                <Text style={styles.loadingText}>正在读取通知…</Text>
              </View>
            ) : null}

            {!loading && rows.length ? (
              <View style={styles.card}>
                {rows.map((row, index) => (
                  <View key={row.id || `${row.title}-${index}`}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={row.title}
                      onPress={() => void openDetail(row)}
                      style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
                    >
                      <Text style={styles.itemTitle} numberOfLines={2}>
                        {row.title}
                      </Text>
                      <View style={styles.meta}>
                        {row.dept ? (
                          <Text style={styles.metaText} numberOfLines={1}>
                            {row.dept}
                          </Text>
                        ) : null}
                        {row.category ? (
                          <View style={styles.tag}>
                            <Text style={styles.tagText}>{row.category}</Text>
                          </View>
                        ) : null}
                        <Text style={styles.metaDate}>{row.publishedAt.slice(0, 16)}</Text>
                      </View>
                    </Pressable>
                    {index < rows.length - 1 ? <View style={styles.separator} /> : null}
                  </View>
                ))}
              </View>
            ) : null}

            {!loading && !rows.length && !error ? (
              <View style={styles.empty}>
                <Ionicons name="megaphone-outline" size={24} color={colors.tertiaryLabel} />
                <Text style={styles.emptyText}>
                  {applied ? `没有标题包含「${applied}」的通知` : '还没有读到通知。'}
                </Text>
                {applied ? (
                  <Text style={styles.emptyHint}>换个关键词试试，或点搜索框的 ✕ 看全部</Text>
                ) : null}
              </View>
            ) : null}

            {!loading && rows.length ? (
              hasMore ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={loadingMore}
                  onPress={() => void loadMore()}
                  style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}
                >
                  {loadingMore ? (
                    <ActivityIndicator color={colors.blue} />
                  ) : (
                    <Text style={styles.moreText}>
                      加载更多（已显示 {rows.length} / 共 {total} 条）
                    </Text>
                  )}
                </Pressable>
              ) : (
                <Text style={styles.tip}>
                  {applied ? `共 ${rows.length} 条匹配，已全部显示。` : `共 ${rows.length} 条，已全部显示。`}
                </Text>
              )
            ) : null}
          </ScrollView>
        </>
      )}

      <AlertDialog
        visible={loginTipOpen}
        title="需要先登录"
        message="学校通知来自信息门户，需要先在 App 里登录一次统一身份认证（建议勾选「7 天免登录」，之后门户会自动登录）。"
        actions={[
          { label: '取消', tone: 'cancel', onPress: () => setLoginTipOpen(false) },
          {
            label: '去登录',
            onPress: () => {
              setLoginTipOpen(false);
              onClose();
              campus.openSheet();
            },
          },
        ]}
      />
    </Sheet>
  );
}

const createStyles = (colors: Palette) =>
  StyleSheet.create({
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.s,
      marginBottom: spacing.m,
    },
    searchBar: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 36,
      paddingHorizontal: spacing.m,
      borderRadius: radius.pill,
      backgroundColor: colors.fill,
    },
    searchInput: {
      flex: 1,
      fontSize: font.subhead,
      color: colors.label,
      padding: 0,
    },
    searchButton: {
      height: 36,
      paddingHorizontal: spacing.l,
      borderRadius: radius.pill,
      backgroundColor: colors.blue,
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: 60,
    },
    searchButtonDisabled: {
      opacity: 0.5,
    },
    searchButtonText: {
      fontSize: font.footnote,
      fontWeight: '600',
      color: '#FFFFFF',
    },
    card: {
      backgroundColor: colors.card,
      borderRadius: radius.card,
      overflow: 'hidden',
      marginBottom: spacing.l,
    },
    item: {
      paddingHorizontal: spacing.l,
      paddingVertical: spacing.m,
    },
    itemPressed: {
      backgroundColor: colors.fill,
    },
    itemTitle: {
      fontSize: font.subhead,
      lineHeight: 21,
      fontWeight: '500',
      color: colors.label,
    },
    meta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      marginTop: 6,
    },
    metaText: {
      flexShrink: 1,
      fontSize: font.caption,
      color: colors.secondaryLabel,
    },
    metaDate: {
      marginLeft: 'auto',
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      fontVariant: ['tabular-nums'],
    },
    tag: {
      paddingHorizontal: 6,
      paddingVertical: 1,
      borderRadius: 4,
      backgroundColor: colors.fill,
    },
    tagText: {
      fontSize: font.caption - 1,
      color: colors.secondaryLabel,
    },
    separator: {
      height: hairline,
      backgroundColor: colors.separator,
      marginLeft: spacing.l,
    },
    backRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 2,
      paddingBottom: spacing.m,
    },
    backText: {
      fontSize: font.footnote,
      fontWeight: '500',
      color: colors.blue,
    },
    detailTitle: {
      fontSize: font.title2 - 4,
      lineHeight: 27,
      fontWeight: '600',
      color: colors.label,
      marginBottom: spacing.s,
    },
    detailMeta: {
      fontSize: font.caption,
      lineHeight: 17,
      color: colors.tertiaryLabel,
      marginBottom: spacing.l,
    },
    detailBody: {
      fontSize: font.subhead,
      lineHeight: 24,
      color: colors.label,
    },
    loading: {
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.xxxl,
    },
    loadingText: {
      fontSize: font.footnote,
      color: colors.secondaryLabel,
      textAlign: 'center',
    },
    errorBox: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: 'rgba(255,59,48,0.1)',
      borderRadius: radius.tile,
      paddingHorizontal: spacing.m,
      paddingVertical: spacing.m,
      marginBottom: spacing.l,
    },
    errorText: {
      flex: 1,
      fontSize: font.footnote,
      lineHeight: 18,
      color: colors.red,
    },
    empty: {
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.xxl,
    },
    emptyText: {
      fontSize: font.footnote,
      color: colors.tertiaryLabel,
      textAlign: 'center',
    },
    emptyHint: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
    },
    moreButton: {
      height: 46,
      borderRadius: radius.tile,
      backgroundColor: colors.fill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    moreText: {
      fontSize: font.footnote,
      fontWeight: '600',
      color: colors.blue,
    },
    tip: {
      fontSize: font.caption,
      color: colors.tertiaryLabel,
      textAlign: 'center',
      marginTop: spacing.s,
    },
    pressed: {
      opacity: 0.6,
    },
  });

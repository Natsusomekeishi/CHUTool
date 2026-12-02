import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AlertDialog } from './AlertDialog';
import { DayPickerSheet } from './DayPickerSheet';
import { Group, Row } from './Group';
import { OptionDialog } from './OptionDialog';
import { PeriodPickerSheet, formatPeriods, toPeriodSegments } from './PeriodPickerSheet';
import { Sheet } from './Sheet';
import {
  buildClassroomOptionsScript,
  buildFreeRoomScript,
  parseClassroomOptions,
  parseFreeRooms,
  parseFreeTotal,
  type ClassroomOptions,
  type FreeRoom,
} from '../services/classroomApi';
import { mondayOf, weekNumberOf } from '../services/termWeeks';
import { useCampus } from '../state/CampusContext';
import { useSettings } from '../state/SettingsContext';
import { useTheme, useThemedStyles } from '../state/ThemeContext';
import { font, radius, spacing, type Palette } from '../theme';

const WEEKDAY_LABEL = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const DAY_MS = 24 * 60 * 60 * 1000;
/** 学校接口每页固定 20 条 */
const PAGE_SIZE = 20;
/** 两次请求至少间隔这么久，否则会返回「请不要过快点点击」 */
const MIN_GAP_MS = 1200;

/**
 * 容量档位。
 *
 * 学校接口的 `seats` 只能表达「容量下限」（>=），所以「小教室 / 中教室」这种上限要靠本地过滤：
 * 中教室把下限 61 交给服务端缩小范围，回来后再筛掉 >=120 的。
 */
type SeatOption = { value: string; label: string; hint: string; min: number; max: number };
const SEAT_OPTIONS: SeatOption[] = [
  { value: '', label: '不限', hint: '所有容量', min: 0, max: Number.POSITIVE_INFINITY },
  { value: 'small', label: '小教室', hint: '60 人及以下', min: 0, max: 60 },
  { value: 'medium', label: '中教室', hint: '61–119 人', min: 61, max: 119 },
  { value: 'large', label: '大教室', hint: '120 人以上', min: 120, max: Number.POSITIVE_INFINITY },
];

const pad = (value: number) => String(value).padStart(2, '0');
const ymdOf = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const parseYmd = (value: string) => {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};
const weekdayOf = (date: Date) => (date.getDay() === 0 ? 7 : date.getDay());
const dateText = (date: Date) => `${date.getMonth() + 1} 月 ${date.getDate()} 日`;

/** 一个连续节次段 + 它的翻页进度 */
type Segment = { begin: number; end: number; pageNo: number; total: number };

/** 同一间教室可能同时出现在多段结果里，按「名称 + 教学楼」去重 */
function mergeRooms(current: FreeRoom[], incoming: FreeRoom[]) {
  const seen = new Set(current.map((room) => `${room.building}|${room.name}`));
  const merged = [...current];
  for (const room of incoming) {
    const key = `${room.building}|${room.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(room);
  }
  return merged;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 空闲教室查询。
 *
 * 数据走隐藏 WebView 复用登录会话（`campus.runWebTask`），接口只能按「教学周 + 星期 + 起止小节」查，
 * 所以多选节次时会按连续段拆成多次请求再合并结果。
 */
export function ClassroomSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const campus = useCampus();
  const { periodArea } = useSettings();

  /** 默认跟随「作息时间」里选的校区：北校区 = 2，南校区北院 = 3 */
  const [campusId, setCampusId] = useState(periodArea === 'south' ? 3 : 2);
  const [dateValue, setDateValue] = useState(() => ymdOf(new Date()));
  const [periods, setPeriods] = useState<number[]>([1, 2, 3, 4]);
  const [buildingId, setBuildingId] = useState('');
  const [seats, setSeats] = useState('');

  const [options, setOptions] = useState<ClassroomOptions | null>(null);
  const [rooms, setRooms] = useState<FreeRoom[]>([]);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** 是否已经查过一次（用于区分「还没查」与「查了没结果」） */
  const [queried, setQueried] = useState(false);

  const [campusOpen, setCampusOpen] = useState(false);
  const [dayOpen, setDayOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [buildingOpen, setBuildingOpen] = useState(false);
  const [seatsOpen, setSeatsOpen] = useState(false);
  const [loginTipOpen, setLoginTipOpen] = useState(false);

  const startedRef = useRef(false);
  const lastQueryAtRef = useRef(0);

  /** 以「同步那一刻是第几周」为锚，把任意日期换算成教学周 */
  const anchor = useMemo(() => {
    const anchorDate = campus.lastSyncAt ? new Date(campus.lastSyncAt) : new Date();
    return { monday: mondayOf(anchorDate), week: campus.data?.week ?? 0 };
  }, [campus.data?.week, campus.lastSyncAt]);

  const selectedDate = useMemo(() => parseYmd(dateValue), [dateValue]);
  const weekday = weekdayOf(selectedDate);
  const weekNo = anchor.week ? weekNumberOf(selectedDate, anchor.monday, anchor.week) : 1;

  const periodText = formatPeriods(periods);
  const buildingLabel =
    options?.buildings.find((item) => item.id === buildingId)?.label ?? '全部教学楼';
  const seatOption =
    SEAT_OPTIONS.find((item) => item.value === seats) ?? SEAT_OPTIONS[0];
  /** 交给接口的容量下限（接口只能表达 >=），上限靠本地过滤 */
  const seatsParam = seatOption.min > 0 ? String(seatOption.min) : '';
  const inSeatRange = (capacity: number) =>
    capacity > 0 ? capacity >= seatOption.min && capacity <= seatOption.max : true;
  const campusLabel = campusId === 3 ? '南校区北院（本部）' : '北校区（渭水）';

  const hasMore = segments.some((segment) => segment.pageNo * PAGE_SIZE < segment.total);

  const dayLabel = useMemo(() => {
    const today = new Date();
    const offset = Math.round(
      (new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate()).getTime() -
        new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) /
        DAY_MS
    );
    const prefix = offset === 0 ? '今天 · ' : offset === 1 ? '明天 · ' : offset === -1 ? '昨天 · ' : '';
    return `${prefix}${dateText(selectedDate)} · ${WEEKDAY_LABEL[selectedDate.getDay()]}`;
  }, [selectedDate]);

  /** 保证两次请求之间至少隔 1.2s，避免被学校限流 */
  const throttle = async () => {
    const wait = MIN_GAP_MS - (Date.now() - lastQueryAtRef.current);
    if (wait > 0) await sleep(wait);
    lastQueryAtRef.current = Date.now();
  };

  const errorText = (code: string) => {
    if (code === 'rate') return '学校那边说「点得太快了」，等 5 秒再点一次就好了。';
    if (code === 'web') return '网页预览里没法复用登录状态，请在手机上使用这个功能。';
    if (code === 'busy') return '上一次查询还没结束，稍等一下再点。';
    if (code === 'timeout') return '学校接口响应超时，请检查网络后再试。';
    if (code === 'project') return '登录状态可能失效了，去「课表」页重新同步一次再试。';
    if (code === 'login') return '登录状态已失效，请重新登录后再查。';
    return '查询失败，请稍后再试。';
  };

  /** 按分段依次查询（每段第一页），边查边展示 */
  const runQuery = async () => {
    if (!campus.isLoggedIn) {
      setLoginTipOpen(true);
      return;
    }
    if (!periods.length) {
      setError('先选至少一个小节。');
      return;
    }

    setLoading(true);
    setError(null);
    setRooms([]);
    setSegments([]);
    setQueried(true);

    const plan: Segment[] = toPeriodSegments(periods).map((segment) => ({
      ...segment,
      pageNo: 0,
      total: 0,
    }));

    let collected: FreeRoom[] = [];
    for (const segment of plan) {
      await throttle();
      const result = await campus.runWebTask(
        buildFreeRoomScript({
          campusId,
          buildingId,
          seats: seatsParam,
          weekday,
          week: weekNo,
          date: dateValue,
          timeBegin: segment.begin,
          timeEnd: segment.end,
          pageNo: 1,
        }),
        25000
      );
      if (!result.ok) {
        setError(errorText(result.error));
        break;
      }
      const list = parseFreeRooms(result.data).filter((room) => inSeatRange(room.capacity));
      collected = mergeRooms(collected, list);
      segment.pageNo = 1;
      segment.total = parseFreeTotal(result.data) || list.length;
      // 逐段刷新：多选节次时不用等全部查完才看到内容
      setRooms(collected);
      setSegments(plan.map((item) => ({ ...item })));
    }

    setLoading(false);
  };

  /** 加载更多：找到第一个还没翻完的分段 */
  const loadMore = async () => {
    const next = segments.find((segment) => segment.pageNo * PAGE_SIZE < segment.total);
    if (!next) return;

    setLoadingMore(true);
    await throttle();
    const result = await campus.runWebTask(
      buildFreeRoomScript({
        campusId,
        buildingId,
        seats: seatsParam,
        weekday,
        week: weekNo,
        date: dateValue,
        timeBegin: next.begin,
        timeEnd: next.end,
        pageNo: next.pageNo + 1,
      }),
      25000
    );
    setLoadingMore(false);

    if (!result.ok) {
      setError(errorText(result.error));
      return;
    }

    const list = parseFreeRooms(result.data).filter((room) => inSeatRange(room.capacity));
    setRooms((prev) => mergeRooms(prev, list));
    setSegments((prev) =>
      prev.map((segment) =>
        segment.begin === next.begin && segment.end === next.end
          ? { ...segment, pageNo: segment.pageNo + 1, total: parseFreeTotal(result.data) || segment.total }
          : segment
      )
    );
  };

  /** 首次打开：拉一次下拉选项（楼栋列表只能从页面里解析） */
  const loadOptions = async () => {
    const result = await campus.runWebTask(buildClassroomOptionsScript(), 25000);
    lastQueryAtRef.current = Date.now();
    if (!result.ok) return;
    const parsed = parseClassroomOptions(result.data);
    if (parsed.buildings.length) setOptions(parsed);
  };

  useEffect(() => {
    if (!visible) {
      startedRef.current = false;
      return;
    }
    if (startedRef.current) return;
    startedRef.current = true;
    void loadOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  /** 结果按教学楼分组，界面更像「找楼」而不是一长串 */
  const grouped = useMemo(() => {
    const map = new Map<string, FreeRoom[]>();
    for (const room of rooms) {
      const key = room.building || '未标注教学楼';
      const list = map.get(key) ?? [];
      list.push(room);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [rooms]);

  return (
    <Sheet visible={visible} title="空闲教室" onClose={onClose} maxHeight="92%">
      <ScrollView showsVerticalScrollIndicator={false} bounces={false}>
        <Group
          title="查询条件"
          footer={anchor.week ? `按第 ${weekNo} 教学周查询` : '同步一次教务数据后才知道教学周'}
        >
          <Row
            icon="location-outline"
            title="校区"
            value={campusLabel}
            iconColor={colors.blue}
            iconBackground={colors.blueSoft}
            chevron
            onPress={() => setCampusOpen(true)}
          />
          <Row
            icon="calendar-outline"
            title="日期"
            value={dayLabel}
            iconColor={colors.indigo}
            iconBackground="rgba(88,86,214,0.12)"
            chevron
            onPress={() => setDayOpen(true)}
          />
          <Row
            icon="time-outline"
            title="节次"
            subtitle={periods.length > 1 ? '可多选，按段查询后合并' : undefined}
            value={periodText}
            iconColor={colors.purple}
            iconBackground="rgba(175,82,222,0.12)"
            chevron
            onPress={() => setPeriodOpen(true)}
          />
          <Row
            icon="business-outline"
            title="教学楼"
            value={buildingLabel}
            iconColor={colors.teal}
            iconBackground="rgba(48,176,199,0.12)"
            chevron
            onPress={() => setBuildingOpen(true)}
          />
          <Row
            icon="people-outline"
            title="容量"
            subtitle={seatOption.hint}
            value={seatOption.label}
            iconColor={colors.orange}
            iconBackground="rgba(255,149,0,0.12)"
            chevron
            onPress={() => setSeatsOpen(true)}
          />
        </Group>

        <Pressable
          accessibilityRole="button"
          disabled={loading}
          onPress={() => void runQuery()}
          style={({ pressed }) => [styles.primaryButton, (pressed || loading) && styles.pressed]}
        >
          {loading ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryButtonText}>
              {queried ? '重新查询' : '查询空闲教室'}
            </Text>
          )}
        </Pressable>

        {error ? (
          <View style={styles.errorBox}>
            <Ionicons name="alert-circle" size={15} color={colors.red} />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        ) : null}

        {rooms.length ? (
          <>
            <View style={styles.summary}>
              <Text style={styles.summaryValue}>{rooms.length}</Text>
              <View style={styles.summaryText}>
                <Text style={styles.summaryTitle}>间空闲教室</Text>
                <Text style={styles.summarySub}>
                  {campusLabel} · {periodText}
                  {buildingId ? ` · ${buildingLabel}` : ''}
                  {seats ? ` · ${seatOption.label}` : ''}
                </Text>
              </View>
            </View>

            {grouped.map(([building, list]) => (
              <Group key={building} title={building}>
                {list.map((room, index) => (
                  <Row
                    key={`${building}-${room.name}-${index}`}
                    title={room.name}
                    subtitle={[room.type, room.campus].filter(Boolean).join(' · ') || undefined}
                    value={`${room.capacity} 人`}
                  />
                ))}
              </Group>
            ))}

            {hasMore ? (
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
                    加载更多（已显示 {rooms.length} 间）
                  </Text>
                )}
              </Pressable>
            ) : (
              <Text style={styles.tip}>
                共 {rooms.length} 间，已全部显示。数据来自教务系统「公共服务 - 空闲教室查询」。
              </Text>
            )}
          </>
        ) : !loading && !error ? (
          <View style={styles.empty}>
            <Ionicons name="business-outline" size={24} color={colors.tertiaryLabel} />
            <Text style={styles.emptyText}>
              {queried
                ? '这个时段没有符合条件的空闲教室，换个节次或放宽容量再试试。'
                : '选好校区、日期和节次后点「查询空闲教室」。\n学校接口只有「按周查询」，一次最多返回 20 间，可以接着加载。'}
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <OptionDialog<string>
        visible={campusOpen}
        title="校区"
        value={String(campusId)}
        options={[
          { value: '2', label: '北校区（渭水）' },
          { value: '3', label: '南校区北院（本部）' },
        ]}
        onSelect={(next) => {
          setCampusOpen(false);
          setCampusId(Number(next));
          setBuildingId('');
        }}
        onCancel={() => setCampusOpen(false)}
      />

      <OptionDialog<string>
        visible={buildingOpen}
        title="教学楼"
        message={options?.buildings.length ? undefined : '还没读到教学楼列表，先用「全部教学楼」查询即可'}
        value={buildingId}
        options={[
          { value: '', label: '全部教学楼' },
          ...(options?.buildings ?? []).map((item) => ({ value: item.id, label: item.label })),
        ]}
        onSelect={(next) => {
          setBuildingOpen(false);
          setBuildingId(next);
        }}
        onCancel={() => setBuildingOpen(false)}
      />

      <OptionDialog<string>
        visible={seatsOpen}
        title="容量"
        message="按教室容纳人数划分"
        value={seats}
        options={SEAT_OPTIONS.map((item) => ({
          value: item.value,
          label: item.label,
          hint: item.hint,
        }))}
        onSelect={(next) => {
          setSeatsOpen(false);
          setSeats(next);
        }}
        onCancel={() => setSeatsOpen(false)}
      />

      <DayPickerSheet
        visible={dayOpen}
        value={dateValue}
        anchorMonday={anchor.monday}
        anchorWeek={anchor.week}
        onSelect={setDateValue}
        onClose={() => setDayOpen(false)}
      />

      <PeriodPickerSheet
        visible={periodOpen}
        value={periods}
        onDone={setPeriods}
        onClose={() => setPeriodOpen(false)}
      />

      <AlertDialog
        visible={loginTipOpen}
        title="需要先登录"
        message="空闲教室来自教务系统，需要先登录信息门户并同步过一次。"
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
    primaryButton: {
      height: 50,
      borderRadius: radius.tile,
      backgroundColor: colors.blue,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.m,
    },
    primaryButtonText: {
      color: '#FFFFFF',
      fontSize: font.headline,
      fontWeight: '600',
    },
    pressed: {
      opacity: 0.6,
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
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.m,
      backgroundColor: colors.card,
      borderRadius: radius.card,
      paddingVertical: spacing.l,
      paddingHorizontal: spacing.l,
      marginBottom: spacing.xl,
    },
    summaryValue: {
      fontSize: font.largeTitle - 6,
      fontWeight: '700',
      color: colors.blue,
      letterSpacing: -1,
      fontVariant: ['tabular-nums'],
    },
    summaryText: {
      flex: 1,
      gap: 2,
    },
    summaryTitle: {
      fontSize: font.subhead,
      fontWeight: '600',
      color: colors.label,
    },
    summarySub: {
      fontSize: font.caption,
      color: colors.secondaryLabel,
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
      lineHeight: 17,
      color: colors.tertiaryLabel,
      textAlign: 'center',
      marginTop: spacing.s,
    },
    empty: {
      alignItems: 'center',
      gap: spacing.s,
      paddingVertical: spacing.xxl,
    },
    emptyText: {
      fontSize: font.footnote,
      lineHeight: 20,
      color: colors.tertiaryLabel,
      textAlign: 'center',
    },
  });

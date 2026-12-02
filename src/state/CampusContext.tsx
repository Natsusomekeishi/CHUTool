import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, Platform } from 'react-native';
import { summarizeGrades, type CampusData } from '../services/campusClient';
import { CampusAuthError, EAMS_BASE } from '../services/casClient';
import { clearWebViewCookies } from '../services/cookieStore';
import { parseEamsPages } from '../services/eamsHtml';
import { normalizeExtracted } from '../services/eamsNormalize';
import { storage } from '../services/storage';
import { halfDaySlot, isSameHalfDay } from '../services/syncScheduler';
import type { VerifiedPages } from '../services/webviewSync';

export type SyncStatus = 'idle' | 'syncing' | 'error' | 'needs-verification';

type CampusApi = {
  hydrated: boolean;
  data: CampusData | null;
  isLoggedIn: boolean;
  account: string;
  rememberAccount: boolean;
  autoSync: boolean;
  lastSyncAt: number | null;
  status: SyncStatus;
  progress: number;
  step: string;
  error: string | null;
  /** 点「同步数据」：已登录→弹「立即同步？」；未登录→直接进登录页 */
  syncPromptOpen: boolean;
  closeSyncPrompt: () => void;
  /** 每次退出登录 +1，用来强制重建登录页 WebView */
  sessionEpoch: number;
  gpa: number;
  credits: number;
  /** 培养方案要求学分（门户「计划完成情况」） */
  requiredCredits: number;
  openSheet: () => void;
  /** 「需要人工过一次滑动验证码」的内置浏览器开关 */
  verificationOpen: boolean;
  openVerification: () => void;
  closeVerification: () => void;
  /** 人工登录成功后把 WebView 抓回来的页面交回上下文 */
  submitVerification: (pages: VerifiedPages) => Promise<boolean>;
  logout: () => Promise<void>;
  syncNow: () => Promise<void>;
  /** 当前排队中的会话同步请求（由隐藏的 SessionSync WebView 执行） */
  syncRequest: { id: number; mode: 'manual' | 'auto' } | null;
  finishSessionSync: (
    result: { ok: true; pages: VerifiedPages } | { ok: false; error: string }
  ) => Promise<void>;
  setRememberAccount: (value: boolean) => Promise<void>;
  setAutoSync: (value: boolean) => Promise<void>;
  clearError: () => void;
  /** 排队中的通用 WebView 任务（如空闲教室 / 门户公告查询） */
  webTask: { id: number; script: string; url: string } | null;
  /**
   * 在隐藏的会话 WebView 里跑一段脚本，拿回 postMessage 的内容。
   *
   * `url` 决定脚本运行在哪个站点的上下文里（同源 fetch 才能带上对应会话）：
   * 默认是教务系统首页，门户（portal.chd.edu.cn）的接口要显式传门户页面地址。
   */
  runWebTask: (script: string, timeoutMs?: number, url?: string) => Promise<WebTaskResult>;
  finishWebTask: (result: { ok: boolean; data?: string; error?: string }) => void;
};

/** 隐藏 WebView 任务的结果：脚本自己 postMessage 回来的东西 */
export type WebTaskResult = { ok: boolean; data: string; error: string };

const CampusContext = createContext<CampusApi | null>(null);

/** 一次会话同步最多等这么久，超时按失败处理 */
const SYNC_TIMEOUT_MS = 30000;

export function CampusProvider({ children }: { children: ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [data, setData] = useState<CampusData | null>(null);
  const [account, setAccount] = useState('');
  const [rememberAccount, setRememberState] = useState(false);
  const [autoSync, setAutoSyncState] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState<number | null>(null);
  const [status, setStatus] = useState<SyncStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [syncPromptOpen, setSyncPromptOpen] = useState(false);
  const [verificationOpen, setVerificationOpen] = useState(false);
  const [sessionEpoch, setSessionEpoch] = useState(0);
  const [webTask, setWebTask] = useState<{ id: number; script: string; url: string } | null>(null);
  const [syncRequest, setSyncRequest] = useState<{ id: number; mode: 'manual' | 'auto' } | null>(
    null
  );

  const openVerification = useCallback(() => setVerificationOpen(true), []);
  const closeVerification = useCallback(() => setVerificationOpen(false), []);
  const closeSyncPrompt = useCallback(() => setSyncPromptOpen(false), []);

  const autoSyncRef = useRef(true);
  const runningRef = useRef(false);
  /** 当前同步请求的编号；WebView 回调与超时都靠它去重 */
  const requestIdRef = useRef<number | null>(null);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 通用 WebView 任务的回调与超时 */
  const webTaskResolveRef = useRef<((value: WebTaskResult) => void) | null>(null);
  const webTaskTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  /* ---------------- 首次读取本地状态 ---------------- */
  useEffect(() => {
    (async () => {
      const [savedAccount, , remember, auto, last, cache] = await Promise.all([
        storage.getAccount(),
        storage.getPassword(),
        storage.getFlag('remember'),
        storage.getFlag('autoSync', true),
        storage.getTimestamp('lastSyncAt'),
        storage.getCache<CampusData>(),
      ]);

      if (savedAccount) setAccount(savedAccount);
      setRememberState(remember);
      setAutoSyncState(auto);
      autoSyncRef.current = auto;
      setLastSyncAt(last);
      if (cache) setData(cache);

      setHydrated(true);
    })().catch(() => setHydrated(true));
  }, []);

  /**
   * 校验解析出来的学号是不是当前登录的这个人。
   * 换账号时若认证服务器还留着上一个人的会话，这里会拿到别人的课表——必须报错而不是当真。
   */
  const verifyPayload = useCallback(
    (payload: Record<string, unknown>, expectedId: string) => {
      const returnedId = (payload.profile as { student?: Record<string, string> } | undefined)
        ?.student?.['学号'];
      if (returnedId && expectedId && returnedId !== expectedId) {
        throw new CampusAuthError(
          `教务系统返回的是学号 ${returnedId} 的数据，与登录学号 ${expectedId} 不一致。请退出后重新登录一次。`
        );
      }
      return payload;
    },
    []
  );

  /* ---------------- 只读同步：由内置浏览器完成，这里只负责解析与落盘 ---------------- */

  /** 合并解析结果并落盘 */
  const commit = useCallback(
    async (payload: Record<string, unknown>) => {
      const parsed = normalizeExtracted(payload);

      // 只有同一个学号才允许沿用旧数据，避免 A 的课表/B 的学号混在一起
      const incomingId = parsed.student?.studentId;
      const previousId = data?.student.studentId;
      const previous = !incomingId || !previousId || incomingId === previousId ? data : null;

      const student = {
        name: parsed.student?.name ?? previous?.student.name ?? '同学',
        studentId: parsed.student?.studentId ?? previous?.student.studentId ?? account,
        college: parsed.student?.college ?? previous?.student.college ?? '',
        major: parsed.student?.major ?? previous?.student.major ?? '',
        className: parsed.student?.className ?? previous?.student.className ?? '',
        grade: parsed.student?.grade ?? previous?.student.grade ?? '',
        campus: parsed.student?.campus ?? previous?.student.campus ?? '',
        enrollYear: parsed.student?.enrollYear ?? previous?.student.enrollYear ?? '',
      };

      const next: CampusData = {
        student,
        courses: parsed.courses?.length ? parsed.courses : previous?.courses ?? [],
        grades: parsed.grades?.length ? parsed.grades : previous?.grades ?? [],
        gradesTerm: parsed.gradesTerm ?? previous?.gradesTerm,
        gpa: parsed.gpa ?? previous?.gpa,
        requiredCredits: parsed.requiredCredits ?? previous?.requiredCredits,
        earnedCredits: parsed.earnedCredits ?? previous?.earnedCredits,
        exams: parsed.exams ?? previous?.exams ?? [],
        emptyRooms: previous?.emptyRooms ?? [],
        term: parsed.term ?? previous?.term ?? '本学期',
        week: parsed.week ?? previous?.week ?? 1,
        fetchedAt: Date.now(),
      };

      setData(next);
      setAccount(student.studentId);
      setLastSyncAt(next.fetchedAt);
      setStatus('idle');
      setProgress(1);
      setStep('同步完成');

      await storage.setCache(next);
      await storage.setTimestamp('lastSyncAt', next.fetchedAt);
      if (student.studentId) await storage.setAccount(student.studentId);

      return {
        courses: next.courses.length,
        grades: next.grades.length,
        exams: next.exams.length,
      };
    },
    [data, account]
  );

  /* ---------------- 同步：交给隐藏的会话 WebView 执行 ---------------- */
  const requestSync = useCallback(
    (mode: 'manual' | 'auto' = 'manual') => {
      if (Platform.OS === 'web') {
        // 网页预览里没有 WebView，无法复用登录状态
        setStatus('error');
        setError('网页预览里无法复用登录状态，请在手机上同步');
        return;
      }
      if (runningRef.current) return;
      const id = Date.now();
      runningRef.current = true;
      requestIdRef.current = id;
      setError(null);
      setStatus('syncing');
      setProgress(0.15);
      setStep(mode === 'auto' ? '正在后台更新教务数据…' : '正在读取教务数据…');
      setSyncRequest({ id, mode });

      // WebView 卡死 / 一直不回调时，别让界面永远停在「同步中」
      if (watchdogRef.current) clearTimeout(watchdogRef.current);
      watchdogRef.current = setTimeout(() => {
        if (requestIdRef.current !== id) return;
        requestIdRef.current = null;
        runningRef.current = false;
        setSyncRequest(null);
        setStatus('error');
        setError('同步超时，请检查网络后再试');
        setProgress(0);
        setStep('');
      }, SYNC_TIMEOUT_MS);
    },
    []
  );
  const syncNow = useCallback(async () => {
    requestSync('manual');
  }, [requestSync]);

  /* ---------------- 通用 WebView 任务：借用已登录的会话跑任意脚本 ---------------- */
  const finishWebTask = useCallback((result: { ok: boolean; data?: string; error?: string }) => {
    const resolve = webTaskResolveRef.current;
    webTaskResolveRef.current = null;
    if (webTaskTimerRef.current) {
      clearTimeout(webTaskTimerRef.current);
      webTaskTimerRef.current = null;
    }
    setWebTask(null);
    resolve?.({ ok: result.ok, data: result.data ?? '', error: result.error ?? '' });
  }, []);

  const runWebTask = useCallback(
    (script: string, timeoutMs = 20000, url = `${EAMS_BASE}/home.action`) =>
      new Promise<WebTaskResult>((resolve) => {
        if (Platform.OS === 'web') {
          resolve({ ok: false, data: '', error: 'web' });
          return;
        }
        // 一次只跑一个任务，避免两个 WebView 抢同一个会话
        if (webTaskResolveRef.current) {
          resolve({ ok: false, data: '', error: 'busy' });
          return;
        }
        webTaskResolveRef.current = resolve;
        setWebTask({ id: Date.now(), script, url });
        webTaskTimerRef.current = setTimeout(() => {
          finishWebTask({ ok: false, error: 'timeout' });
        }, timeoutMs);
      }),
    [finishWebTask]
  );

  /** 点「同步数据」的唯一入口：已登录先问一句，未登录就直接登录 */
  const openSheet = useCallback(() => {
    if (data) {
      setSyncPromptOpen(true);
      return;
    }
    setVerificationOpen(true);
  }, [data]);

  /** 隐藏 WebView 把抓到的页面交回来 */
  const finishSessionSync = useCallback(
    async (result: { ok: true; pages: VerifiedPages } | { ok: false; error: string }) => {
      if (requestIdRef.current === null) return;
      requestIdRef.current = null;
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
      const mode = syncRequest?.mode ?? 'manual';
      setSyncRequest(null);

      if (result.ok) {
        setProgress(0.7);
        setStep('正在解析教务数据…');
        try {
          const expectedId = account;
          const payload = verifyPayload(parseEamsPages(result.pages), expectedId);
          await commit(payload);
        } catch (err) {
          const message = err instanceof CampusAuthError ? err.message : '解析教务数据失败';
          setStatus('error');
          setError(message);
          setProgress(0);
        } finally {
          runningRef.current = false;
        }
        return;
      }

      // 会话失效：手动同步直接弹登录页，自动同步只提示 + 推送通知
      if (result.error === 'not-logged-in') {
        setStatus('needs-verification');
        setProgress(0);
        setStep('');
        if (mode === 'auto') {
          setError('自动同步失败，请重新登录');
          void import('../services/notificationScheduler')
            .then((mod) =>
              mod.notifyNow('自动同步失败', '教务系统登录已过期，请打开霓裳助手重新登录一次。')
            )
            .catch(() => undefined);
        } else {
          setError(null);
          setVerificationOpen(true);
        }
      } else {
        setStatus('error');
        setError('读取教务数据失败，请确认已连接校园网 / 学校 VPN 后重试');
        setProgress(0);
        setStep('');
        if (mode === 'auto') {
          void import('../services/notificationScheduler')
            .then((mod) => mod.notifyNow('自动同步失败', '读取教务数据失败，请连上校园网后重新同步。'))
            .catch(() => undefined);
        }
      }

      runningRef.current = false;
    },
    [account, commit, syncRequest, verifyPayload]
  );

  /* ---------------- 人工验证：WebView 登录后交回页面 ---------------- */
  const submitVerification = useCallback(
    async (pages: VerifiedPages) => {
      if (!pages || !Object.keys(pages).length) {
        setStatus('error');
        setError('未能读取到教务数据，请确认已连接校园网 / 学校 VPN');
        return false;
      }

      setVerificationOpen(false);
      setStatus('syncing');
      setError(null);
      setProgress(0.6);
      setStep('正在解析教务数据…');

      try {
        const expectedId = account;
        const payload = verifyPayload(parseEamsPages(pages), expectedId);

        // 抓回来的其实是登录页（还没真正登录）时，一个字段都解析不出来，别当成成功
        const parsed = normalizeExtracted(payload);
        if (!parsed.student?.studentId && !parsed.courses?.length && !parsed.grades?.length) {
          setStatus('error');
          setError('没读到教务数据，请确认在弹出的页面里已经登录成功');
          setProgress(0);
          setStep('');
          return false;
        }

        await commit(payload);
        return true;
      } catch (err) {
        const message = err instanceof CampusAuthError ? err.message : '解析教务数据失败';
        setStatus('error');
        setError(message);
        setProgress(0);
        setStep('');
        return false;
      } finally {
        runningRef.current = false;
      }
    },
    [account, commit, verifyPayload]
  );

  /* ---------------- 自动同步：上午 / 下午首次打开 App 各同步一次 ---------------- */
  /** 本次运行已经尝试过的半天（`2026-10-28-AM`），避免同一个半天反复重试 */
  const autoSlotRef = useRef<string | null>(null);
  const [foregroundTick, setForegroundTick] = useState(0);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      // 回到前台重新判定「这个半天是否已同步」
      setForegroundTick((tick) => tick + 1);
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!hydrated || Platform.OS === 'web') return;
    if (!autoSyncRef.current) return;
    if (runningRef.current) return;
    // 没同步过（没有缓存）就不主动跑，等用户自己登录
    if (!data) return;

    const slot = halfDaySlot(Date.now());
    if (autoSlotRef.current === slot) return;
    if (lastSyncAt && isSameHalfDay(lastSyncAt, Date.now())) {
      autoSlotRef.current = slot;
      return;
    }
    autoSlotRef.current = slot;
    // 放进宏任务里跑，避开「effect 里同步 setState」的级联渲染
    const timer = setTimeout(() => requestSync('auto'), 0);
    return () => clearTimeout(timer);
  }, [hydrated, data, lastSyncAt, foregroundTick, requestSync]);
  const setAutoSync = useCallback(async (value: boolean) => {
    setAutoSyncState(value);
    autoSyncRef.current = value;
    await storage.setFlag('autoSync', value);
    if (value) {
      // 自动同步复用本机保留的信息门户登录状态，顺便把「保存登录信息」也置上
      setRememberState(true);
      await storage.setFlag('remember', true);
    }
  }, []);

  const setRememberAccount = useCallback(async (value: boolean) => {
    setRememberState(value);
    await storage.setFlag('remember', value);

    // 不保存登录信息就没法自动同步，一并关掉
    if (!value && autoSyncRef.current) {
      autoSyncRef.current = false;
      setAutoSyncState(false);
      await storage.setFlag('autoSync', false);
    }
  }, []);

  const logout = useCallback(async () => {
    // 先清掉 WebView 的 Cookie，再清本地缓存：否则下次打开登录页还是已登录状态
    await clearWebViewCookies();
    // 退出后回到出厂状态：自动同步默认开启（没有登录信息时不会真的跑）
    autoSyncRef.current = true;
    setData(null);
    setAccount('');
    setRememberState(false);
    setAutoSyncState(true);
    setLastSyncAt(null);
    setStatus('idle');
    setProgress(0);
    setStep('');
    setError(null);
    setSessionEpoch((epoch) => epoch + 1);
    await storage.clearAll();
  }, []);

  // GPA / 学分优先用门户「计划完成情况」的官方数字，拿不到才退回本地加权计算
  const { gpa: computedGpa, credits: computedCredits } = useMemo(
    () => summarizeGrades(data?.grades ?? []),
    [data?.grades]
  );
  const gpa = data?.gpa || computedGpa;
  const credits = data?.earnedCredits || computedCredits;

  const api = useMemo<CampusApi>(
    () => ({
      hydrated,
      data,
      isLoggedIn: Boolean(data),
      account,
      rememberAccount,
      autoSync,
      lastSyncAt,
      status,
      progress,
      step,
      error,
      syncPromptOpen,
      closeSyncPrompt,
      sessionEpoch,
      gpa,
      credits,
      requiredCredits: data?.requiredCredits ?? 0,
      openSheet,
      verificationOpen,
      openVerification,
      closeVerification,
      submitVerification,
      logout,
      syncNow,
      syncRequest,
      finishSessionSync,
      setRememberAccount,
      setAutoSync,
      clearError: () => {
        setError(null);
        setStatus((current) => (current === 'error' ? 'idle' : current));
      },
      webTask,
      runWebTask,
      finishWebTask,
    }),
    [
      hydrated,
      data,
      account,
      rememberAccount,
      autoSync,
      lastSyncAt,
      status,
      progress,
      step,
      error,
      syncPromptOpen,
      sessionEpoch,
      gpa,
      credits,
      submitVerification,
      logout,
      syncNow,
      syncRequest,
      finishSessionSync,
      setRememberAccount,
      setAutoSync,
      openSheet,
      closeSyncPrompt,
      openVerification,
      closeVerification,
      verificationOpen,
      webTask,
      runWebTask,
      finishWebTask,
    ]
  );

  return <CampusContext.Provider value={api}>{children}</CampusContext.Provider>;
}

export function useCampus() {
  const context = useContext(CampusContext);
  if (!context) {
    throw new Error('useCampus 必须在 CampusProvider 内使用');
  }
  return context;
}

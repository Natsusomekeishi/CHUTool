import { useState } from 'react';

import { AlertDialog } from './AlertDialog';
import { WebLoginSheet } from './WebLoginSheet';
import { useCampus } from '../state/CampusContext';

/**
 * 把「同步数据」相关的全局弹层挂在 AppShell 上。
 *
 * 1. 点「同步数据」且已登录 → 问一句要不要马上同步（同步 / 取消）；
 * 2. 点「同步数据」且未登录 → 直接进登录页（没有中间界面）；
 * 3. 登录并读完数据后 → 问一句要不要把登录信息留在本地，同意就默认开启每日自动同步。
 */
export function VerificationHost() {
  const campus = useCampus();
  const [saveOpen, setSaveOpen] = useState(false);

  return (
    <>
      <AlertDialog
        visible={campus.syncPromptOpen}
        title="立即同步？"
        message={
          campus.lastSyncAt
            ? `上次同步是 ${new Date(campus.lastSyncAt).toLocaleString('zh-CN', {
                month: 'long',
                day: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              })}，现在再读一次信息门户里的课表、成绩和考试安排。`
            : '现在读一次信息门户里的课表、成绩和考试安排。'
        }
        actions={[
          { label: '取消', tone: 'cancel', onPress: campus.closeSyncPrompt },
          {
            label: '同步',
            onPress: () => {
              campus.closeSyncPrompt();
              void campus.syncNow();
            },
          },
        ]}
      />

      <WebLoginSheet
        key={campus.sessionEpoch}
        visible={campus.verificationOpen}
        experienced={Boolean(campus.data)}
        onClose={campus.closeVerification}
        onPages={(pages) => {
          void campus.submitVerification(pages).then((ok) => {
            // 登录弹层里嵌着 WebView，等它关干净再弹下一个对话框：
            // 两个 Modal 交叠（尤其第一个含 WebView）在 Android 上容易整屏卡住
            if (ok) setTimeout(() => setSaveOpen(true), 450);
          });
        }}
      />

      <AlertDialog
        visible={!campus.verificationOpen && campus.status === 'error' && Boolean(campus.error)}
        title="同步失败"
        message={campus.error ?? ''}
        actions={[{ label: '知道了', onPress: campus.clearError }]}
      />

      <AlertDialog
        visible={saveOpen}
        title="保存登录信息到本地？"
        message="保存后不用再输账号密码，上午、下午首次打开 App 时会各自动同步一次课表、成绩与考试安排。登录信息（Cookie 与会话）只留在本机的 WebView 里，不会上传到任何服务器。"
        actions={[
          {
            label: '暂不保存',
            tone: 'cancel',
            onPress: () => setSaveOpen(false),
          },
          {
            label: '保存并开启自动同步',
            onPress: () => {
              setSaveOpen(false);
              void campus.setRememberAccount(true);
              void campus.setAutoSync(true);
            },
          },
        ]}
      />
    </>
  );
}

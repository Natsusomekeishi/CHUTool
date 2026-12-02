# 打包与内测分发（v0.0.1）

App 用 **EAS Build**（Expo 云端构建）出包，不需要本地 Xcode / Android Studio。
配置见 `eas.json`，应用标识见 `app.json`：

| 平台    | 标识                                            |
| ------- | ----------------------------------------------- |
| iOS     | `com.chutool.app`（`ios.bundleIdentifier`） |
| Android | `com.chutool.app`（`android.package`）      |

版本号：`version` = `0.0.1`，Android `versionCode` = 1，iOS `buildNumber` = "1"。

## 构建档（eas.json）

| profile         | 产物                                    | 用途                       | 需要 Apple 开发者账号 |
| --------------- | --------------------------------------- | -------------------------- | --------------------- |
| `preview`     | Android `.apk` / iOS Ad Hoc `.ipa`  | 内部测试（可直接装到真机） | iOS 需要              |
| `development` | 带 `expo-dev-client` 的调试包         | 日常开发                   | iOS 需要              |
| `simulator`   | iOS 模拟器 `.tar.gz`（内含 `.app`） | 没有开发者账号时预览 iOS   | 不需要                |
| `production`  | Android `.aab`（Play 上架）           | 正式发布                   | iOS 需要              |

## 常用命令

```bash
eas login                       # 登录你自己的 Expo 账号

# Android 内测 APK（EAS 会自动生成并托管 keystore）
eas build -p android --profile preview           # 或 npm run build:android

# iOS 内测 IPA（Ad Hoc，仅限已注册的设备 UDID）
eas build -p ios --profile preview               # 或 npm run build:ios

# 没有 Apple 开发者账号时：iOS 模拟器包
eas build -p ios --profile simulator             # 或 npm run build:ios-sim

# 查看构建列表 / 直接装到设备
eas build:list
eas build:run -p android --latest
```

构建完成后 CLI 会打印下载地址，也可以直接到
`https://expo.dev/accounts/<你的账号>/projects/chutool/builds` 下载。

## iOS 真机内测的前置条件

Ad Hoc 分发**必须**有 **Apple Developer Program（付费 $99/年）** 的账号：

1. `eas build -p ios --profile preview` 会要求输入 **Apple ID + 密码 + 两步验证码**
   —— 这一步只能本人在终端里完成，不要在聊天里传密码。
2. EAS 会自动创建/复用 Distribution Certificate 与 Ad Hoc Provisioning Profile。
3. 首次还需要把测试设备的 **UDID 注册**到描述文件里：
   `eas device:create`（生成注册链接，用 iPhone Safari 打开即可收集 UDID）。
4. 装包：`eas build:run -p ios --latest`，或把 `.ipa` 拖进 Apple Configurator / Xcode Devices。

如果暂时没有开发者账号，可选：

- **iOS 模拟器包**（`--profile simulator`）：不需要任何账号，但只能在装了 Xcode 的 Mac 上跑。
- **Expo Go / 开发构建 + 局域网**：`npm start`，用 Expo Go 扫码（部分原生能力如本地通知受限）。

## 注意

- `app.json` 里的 `ITSAppUsesNonExemptEncryption: false` 是为了免掉 App Store Connect 每次上传的加密合规问询，
  本项目只用 HTTPS 标准加密，保持 `false` 即可。
- `app.json` 里没有预置 EAS `projectId`（已移除原作者账号绑定），首次构建前先在本机执行一次
  `npx eas-cli init`（或 `eas init`），把项目绑定到你自己的 Expo 账号。
- 没有安装 `expo-updates`，因此 `eas.json` 里**不要**写 `channel`，否则构建会提示
  "the expo-updates package hasn't been installed"；本项目走整包更新。
- `@preeternal/react-native-cookie-manager`（清 WebView Cookie）是**原生模块**：加了它之后
  Expo Go 跑不起来，必须重新出 development build / APK / IPA 才能生效。
- 每次改完代码记得先 `npm run typecheck` / `npm run lint`，再出包。

## 模拟器包装机步骤（macOS）

先在 `eas build -p ios --profile simulator` 的输出里拿到 `.tar.gz` 下载地址：

```bash
tar -xzf app.tar.gz                                          # 得到 app.app
xcrun simctl boot "iPhone 16"                                # 启动一个模拟器
open -a Simulator
xcrun simctl install booted app.app
xcrun simctl launch booted com.chutool.app
```

> iOS 真机包（Ad Hoc `.ipa` 或 TestFlight）需要付费 Apple Developer Program，
> 免费 Apple ID 只能出模拟器包。详见上一节「iOS 真机内测的前置条件」。

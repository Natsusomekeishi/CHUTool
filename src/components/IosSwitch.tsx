import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';

import { useTheme } from '../state/ThemeContext';

/** iOS 系统开关的尺寸：轨道 51×31，旋钮 27，左右各留 2pt */
const TRACK_WIDTH = 51;
const TRACK_HEIGHT = 31;
const KNOB_SIZE = 27;
const PAD = (TRACK_HEIGHT - KNOB_SIZE) / 2;

/**
 * iOS 风格的开关。
 *
 * 为什么不用 RN 的 `Switch`：Android 上它会渲染成 Material 的开关（细长轨道 + 小圆点），
 * 和 App 里其余 iOS 观感对不上。这里自己画一个 51×31 的胶囊 + 白色旋钮，
 * 三端外观完全一致。
 */
export function IosSwitch({
  value,
  onValueChange,
  accessibilityLabel,
}: {
  value: boolean;
  onValueChange: (next: boolean) => void;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  // 用 useState 而不是 useRef：Animated.Value 是稳定对象，且渲染期读它不会触发 refs 规则
  const [progress] = useState(() => new Animated.Value(value ? 1 : 0));

  useEffect(() => {
    Animated.timing(progress, {
      toValue: value ? 1 : 0,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      // 轨道颜色要跟着插值，只能用 JS driver
      useNativeDriver: false,
    }).start();
  }, [progress, value]);

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [PAD, TRACK_WIDTH - KNOB_SIZE - PAD],
  });
  const backgroundColor = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.switchTrackOff, colors.switchTrackOn],
  });

  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ checked: value }}
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      style={({ pressed }) => [styles.pressable, pressed && styles.pressed]}
    >
      <Animated.View style={[styles.track, { backgroundColor }]}>
        <Animated.View
          style={[
            styles.knob,
            { backgroundColor: colors.switchKnob, shadowColor: colors.switchKnobShadow },
            { transform: [{ translateX }] },
          ]}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.8,
  },
  track: {
    width: TRACK_WIDTH,
    height: TRACK_HEIGHT,
    borderRadius: TRACK_HEIGHT / 2,
    justifyContent: 'center',
  },
  knob: {
    width: KNOB_SIZE,
    height: KNOB_SIZE,
    borderRadius: KNOB_SIZE / 2,
    shadowOpacity: 0.16,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
});

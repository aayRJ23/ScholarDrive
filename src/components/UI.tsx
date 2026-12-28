import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React from 'react';
import {
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { AppTheme } from '../theme/theme';
import { PressableScale } from './Motion';

export function Card({
  theme,
  children,
  style,
  onPress,
}: {
  theme: AppTheme;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
}) {
  const baseStyle: ViewStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.borderLight,
    borderWidth: 1,
    borderRadius: 16,
    padding: 13,
  };
  if (onPress) {
    return (
      <PressableScale onPress={onPress} scaleTo={0.98} haptic style={[baseStyle, style]}>
        {children}
      </PressableScale>
    );
  }
  return <View style={[baseStyle, style]}>{children}</View>;
}

export function SectionTitle({
  theme,
  title,
  rightLabel,
  onRightPress,
}: {
  theme: AppTheme;
  title: string;
  rightLabel?: string;
  onRightPress?: () => void;
}) {
  return (
    <View style={styles.secRow}>
      <Text style={[styles.secTitle, { color: theme.text }]}>{title}</Text>
      {rightLabel && onRightPress ? (
        <TouchableOpacity onPress={onRightPress} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Text style={[styles.secAction, { color: theme.primary }]}>{rightLabel}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

export function Chip({
  theme,
  label,
  selected,
  color,
  onPress,
}: {
  theme: AppTheme;
  label: string;
  selected?: boolean;
  color?: string;
  onPress?: () => void;
}) {
  const bg = selected ? color || theme.primary : theme.surfaceAlt;
  const fg = selected ? '#FFFFFF' : theme.textSecondary;
  return (
    <PressableScale
      onPress={() => {
        if (onPress) {
          Haptics.selectionAsync().catch(() => {});
          onPress();
        }
      }}
      disabled={!onPress}
      scaleTo={0.94}
      style={[
        styles.chip,
        {
          backgroundColor: bg,
          borderColor: selected ? bg : theme.borderLight,
          borderWidth: 1,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

export function Badge({
  label,
  bg,
  fg,
}: {
  label: string;
  bg: string;
  fg: string;
}) {
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

export function EmptyState({
  theme,
  icon,
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  theme: AppTheme;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
      <View style={[styles.emptyIconWrap, { backgroundColor: theme.surfaceAlt }]}>
        <Ionicons name={icon} size={28} color={theme.textMuted} />
      </View>
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptySub, { color: theme.textMuted }]}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <PressableScale
          onPress={onAction}
          haptic
          style={[styles.emptyBtn, { backgroundColor: theme.primary }]}
        >
          <Text style={styles.emptyBtnText}>{actionLabel}</Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

export function LabeledInput({
  theme,
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  secureTextEntry,
  autoCapitalize,
}: {
  theme: AppTheme;
  label: string;
  value: string;
  onChangeText: (t: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'numeric' | 'email-address';
  secureTextEntry?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words';
}) {
  return (
    <View style={{ marginBottom: 10 }}>
      <Text style={[styles.inputLabel, { color: theme.textSecondary }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={theme.textMuted}
        multiline={multiline}
        keyboardType={keyboardType}
        secureTextEntry={secureTextEntry}
        autoCapitalize={autoCapitalize}
        style={[
          styles.input,
          {
            backgroundColor: theme.surfaceAlt,
            color: theme.text,
            borderColor: theme.border,
            minHeight: multiline ? 84 : 44,
            textAlignVertical: multiline ? 'top' : 'center',
          },
        ]}
      />
    </View>
  );
}

export function PrimaryButton({
  theme,
  label,
  onPress,
  icon,
  variant = 'primary',
  style,
  disabled,
}: {
  theme: AppTheme;
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: 'primary' | 'secondary' | 'danger' | 'success';
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
}) {
  const bg =
    variant === 'danger'
      ? theme.danger
      : variant === 'success'
        ? theme.success
        : variant === 'secondary'
          ? theme.surfaceAlt
          : theme.primary;
  const fg = variant === 'secondary' ? theme.text : '#FFFFFF';
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      haptic
      scaleTo={0.96}
      style={[
        styles.btn,
        {
          backgroundColor: bg,
          borderWidth: variant === 'secondary' ? 1 : 0,
          borderColor: theme.border,
        },
        style,
      ]}
    >
      {icon ? <Ionicons name={icon} size={17} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]} numberOfLines={1}>
        {label}
      </Text>
    </PressableScale>
  );
}

/**
 * Consistent iOS-style segmented pill bar (matches Auth/Dock design language).
 */
export function SegmentedBar<T extends string>({
  theme,
  options,
  value,
  onChange,
}: {
  theme: AppTheme;
  options: { key: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        backgroundColor: theme.surfaceAlt,
        borderColor: theme.borderLight,
        borderWidth: 1,
        borderRadius: 13,
        padding: 3,
        marginBottom: 10,
      }}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <TouchableOpacity
            key={opt.key}
            activeOpacity={0.78}
            onPress={() => {
              if (!active) {
                Haptics.selectionAsync().catch(() => {});
                onChange(opt.key);
              }
            }}
            style={{
              flex: 1,
              paddingVertical: 8,
              borderRadius: 10,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: active ? theme.navy : 'transparent',
            }}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: 12.2,
                fontWeight: active ? '800' : '600',
                color: active ? '#FFFFFF' : theme.textSecondary,
              }}
            >
              {opt.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  secRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    marginBottom: 8,
  },
  secTitle: { fontSize: 15.5, fontWeight: '800', letterSpacing: -0.25 },
  secAction: { fontSize: 12.5, fontWeight: '700' },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    marginRight: 6,
    marginBottom: 6,
  },
  chipText: { fontSize: 11.8, fontWeight: '700' },
  badge: { paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 6, alignSelf: 'flex-start' },
  badgeText: { fontSize: 10, fontWeight: '800', letterSpacing: 0.2 },
  empty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 22,
    alignItems: 'center',
    marginVertical: 6,
  },
  emptyIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 15, fontWeight: '800', marginTop: 10 },
  emptySub: { fontSize: 12.5, textAlign: 'center', marginTop: 4, lineHeight: 18 },
  emptyBtn: { marginTop: 12, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 10 },
  emptyBtnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  inputLabel: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11.5,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  btnText: { fontSize: 13.5, fontWeight: '700' },
});

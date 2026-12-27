import { Ionicons } from '@expo/vector-icons';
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
    padding: 14,
  };
  if (onPress) {
    return (
      <TouchableOpacity activeOpacity={0.78} onPress={onPress} style={[baseStyle, style]}>
        {children}
      </TouchableOpacity>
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
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={onPress}
      disabled={!onPress}
      style={[styles.chip, { backgroundColor: bg }]}
    >
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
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
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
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
      <Ionicons name={icon} size={32} color={theme.textMuted} />
      <Text style={[styles.emptyTitle, { color: theme.text }]}>{title}</Text>
      <Text style={[styles.emptySub, { color: theme.textMuted }]}>{subtitle}</Text>
      {actionLabel && onAction ? (
        <TouchableOpacity
          onPress={onAction}
          style={[styles.emptyBtn, { backgroundColor: theme.primary }]}
        >
          <Text style={styles.emptyBtnText}>{actionLabel}</Text>
        </TouchableOpacity>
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
    <TouchableOpacity
      activeOpacity={0.8}
      onPress={onPress}
      disabled={disabled}
      style={[styles.btn, { backgroundColor: bg, opacity: disabled ? 0.55 : 1 }, style]}
    >
      {icon ? <Ionicons name={icon} size={17} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </TouchableOpacity>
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
  secTitle: { fontSize: 16, fontWeight: '800', letterSpacing: -0.2 },
  secAction: { fontSize: 13, fontWeight: '700' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 99,
    marginRight: 6,
    marginBottom: 6,
  },
  chipText: { fontSize: 12, fontWeight: '700' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  badgeText: { fontSize: 10.5, fontWeight: '800' },
  empty: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 16,
    padding: 24,
    alignItems: 'center',
    marginVertical: 8,
  },
  emptyTitle: { fontSize: 15, fontWeight: '700', marginTop: 8 },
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
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  btnText: { fontSize: 14, fontWeight: '700' },
});

import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppTheme } from '../theme/theme';
import { PressableScale } from './Motion';

interface ActionBtn {
  label?: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  variant?: 'primary' | 'surface';
}

/**
 * Consistent, overflow-proof header across every screen.
 * Title block always shrinks cleanly (flex: 1, minWidth: 0) so right buttons
 * NEVER clip off-screen on narrow iPhones or wide iPads.
 */
export function ScreenHeader({
  theme,
  title,
  subtitle,
  action,
  secondaryAction,
  onOpenProfile,
  avatarLetter,
}: {
  theme: AppTheme;
  title: string;
  subtitle?: string;
  action?: ActionBtn;
  secondaryAction?: ActionBtn;
  onOpenProfile?: () => void;
  avatarLetter?: string;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.left}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.title, { color: theme.text }]}>
          {title}
        </Text>
        {subtitle ? (
          <Text numberOfLines={1} ellipsizeMode="tail" style={[styles.sub, { color: theme.textMuted }]}>
            {subtitle}
          </Text>
        ) : null}
      </View>

      <View style={styles.right}>
        {secondaryAction ? (
          <PressableScale
            haptic
            scaleTo={0.92}
            onPress={secondaryAction.onPress}
            style={[
              styles.iconBtn,
              {
                backgroundColor:
                  secondaryAction.variant === 'primary' ? theme.primary : theme.surface,
                borderColor:
                  secondaryAction.variant === 'primary' ? theme.primary : theme.border,
              },
            ]}
          >
            <Ionicons
              name={secondaryAction.icon}
              size={18}
              color={secondaryAction.variant === 'primary' ? '#FFFFFF' : theme.text}
            />
          </PressableScale>
        ) : null}

        {action ? (
          <PressableScale
            haptic
            scaleTo={0.94}
            onPress={action.onPress}
            style={[
              action.label ? styles.pillBtn : styles.iconBtn,
              {
                backgroundColor: action.variant === 'surface' ? theme.surface : theme.primary,
                borderColor: action.variant === 'surface' ? theme.border : theme.primary,
              },
            ]}
          >
            <Ionicons
              name={action.icon}
              size={action.label ? 17 : 19}
              color={action.variant === 'surface' ? theme.text : '#FFFFFF'}
            />
            {action.label ? (
              <Text
                numberOfLines={1}
                style={[
                  styles.pillTxt,
                  { color: action.variant === 'surface' ? theme.text : '#FFFFFF' },
                ]}
              >
                {action.label}
              </Text>
            ) : null}
          </PressableScale>
        ) : null}

        {onOpenProfile ? (
          <PressableScale
            haptic
            scaleTo={0.92}
            onPress={onOpenProfile}
            style={[styles.avatarBtn, { backgroundColor: theme.navy, borderColor: theme.heroBorder }]}
          >
            <Text style={[styles.avatarTxt, { color: theme.heroSoftText }]}>
              {(avatarLetter || 'S').slice(0, 1).toUpperCase()}
            </Text>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  left: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    paddingRight: 4,
  },
  title: {
    fontSize: 21.5,
    fontWeight: '900',
    letterSpacing: -0.45,
  },
  sub: {
    fontSize: 11.8,
    marginTop: 1,
    fontWeight: '500',
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
  },
  pillTxt: {
    fontSize: 12.8,
    fontWeight: '800',
  },
  avatarBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarTxt: {
    color: '#7DD3FC',
    fontSize: 14,
    fontWeight: '900',
  },
});

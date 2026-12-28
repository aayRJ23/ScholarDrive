import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';

/**
 * Silky Apple-style branded splash loader (~1.25s) shown at startup.
 */
export function AnimatedSplashLoader({ onFinish }: { onFinish: () => void }) {
  const logoScale = useRef(new Animated.Value(0.76)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const barProgress = useRef(new Animated.Value(0)).current;
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const ringScale = useRef(new Animated.Value(0.9)).current;
  const ringOpacity = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.spring(logoScale, {
        toValue: 1,
        speed: 14,
        bounciness: 8,
        useNativeDriver: true,
      }),
      Animated.timing(logoOpacity, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(barProgress, {
        toValue: 1,
        duration: 1050,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: false,
      }),
      Animated.loop(
        Animated.parallel([
          Animated.timing(ringScale, { toValue: 1.42, duration: 950, useNativeDriver: true }),
          Animated.timing(ringOpacity, { toValue: 0, duration: 950, useNativeDriver: true }),
        ])
      ),
    ]).start();

    const timer = setTimeout(() => {
      Animated.timing(screenOpacity, {
        toValue: 0,
        duration: 280,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start(() => onFinish());
    }, 1150);

    return () => clearTimeout(timer);
  }, [logoScale, logoOpacity, barProgress, screenOpacity, ringScale, ringOpacity, onFinish]);

  const barWidth = barProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View style={[styles.wrap, { opacity: screenOpacity }]}>
      <View style={styles.center}>
        <Animated.View
          style={[
            styles.glowRing,
            {
              opacity: ringOpacity,
              transform: [{ scale: ringScale }],
            },
          ]}
        />
        <Animated.View
          style={[
            styles.iconCard,
            {
              opacity: logoOpacity,
              transform: [{ scale: logoScale }],
            },
          ]}
        >
          <Image
            source={require('../../assets/icon.png')}
            style={styles.icon}
            resizeMode="cover"
          />
        </Animated.View>

        <Animated.View style={{ opacity: logoOpacity, alignItems: 'center', marginTop: 18 }}>
          <Text style={styles.brand}>ScholarDrive</Text>
          <Text style={styles.sub}>Offline-First Academic OS</Text>
        </Animated.View>

        <View style={styles.track}>
          <Animated.View style={[styles.fill, { width: barWidth }]} />
        </View>
      </View>

      <Text style={styles.foot}>AES-256 Vault • Own Google Drive • Zero Fees</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#0B192C',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
  },
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  glowRing: {
    position: 'absolute',
    top: -12,
    width: 120,
    height: 120,
    borderRadius: 38,
    borderWidth: 2,
    borderColor: '#38BDF8',
  },
  iconCard: {
    width: 96,
    height: 96,
    borderRadius: 26,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(125,211,252,0.4)',
    shadowColor: '#38BDF8',
    shadowOpacity: 0.45,
    shadowRadius: 22,
    elevation: 12,
  },
  icon: {
    width: '100%',
    height: '100%',
  },
  brand: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: -0.6,
  },
  sub: {
    color: '#7DD3FC',
    fontSize: 12.5,
    fontWeight: '600',
    marginTop: 4,
    letterSpacing: 0.3,
  },
  track: {
    width: 168,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
    marginTop: 28,
  },
  fill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#38BDF8',
  },
  foot: {
    position: 'absolute',
    bottom: 42,
    color: '#64748B',
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
});

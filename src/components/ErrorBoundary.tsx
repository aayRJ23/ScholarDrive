import * as Clipboard from 'expo-clipboard';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error) {
    console.warn('[ScholarDrive ErrorBoundary]', error?.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.wrap}>
          <Text style={styles.emoji}>🛡️</Text>
          <Text style={styles.title}>Something hiccuped — your data is safe!</Text>
          <Text style={styles.msg}>{this.state.message}</Text>
          <TouchableOpacity
            style={styles.btn}
            onPress={() => this.setState({ hasError: false, message: '' })}
          >
            <Text style={styles.btnText}>Reload Screen</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, { backgroundColor: 'rgba(255,255,255,0.12)', marginTop: 10 }]}
            onPress={() => Clipboard.setStringAsync(this.state.message).catch(() => {})}
          >
            <Text style={styles.btnText}>Copy Error Details</Text>
          </TouchableOpacity>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 28,
    backgroundColor: '#0B192C',
  },
  emoji: { fontSize: 42, marginBottom: 12 },
  title: { fontSize: 19, fontWeight: '800', color: '#FFFFFF', textAlign: 'center', marginBottom: 8 },
  msg: { fontSize: 13, color: '#CBD5E1', textAlign: 'center', marginBottom: 20 },
  btn: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 12,
  },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});

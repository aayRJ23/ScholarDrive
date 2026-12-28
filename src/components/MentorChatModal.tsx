import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  ScrollView,
  ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  askMentor,
  MENTOR_QUICK_PROMPTS,
  MentorAction,
  MentorMessage,
} from '../services/mentor';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { createId } from '../utils/id';
import { FadeSlideIn, KeyboardSafe, PressableScale, PulseDot } from './Motion';
import { Badge, LabeledInput, PrimaryButton } from './UI';

export function MentorChatModal({
  visible,
  theme,
  initialQuestion,
  onClose,
  onNavigateAction,
}: {
  visible: boolean;
  theme: AppTheme;
  initialQuestion?: string;
  onClose: () => void;
  onNavigateAction: (target: MentorAction['target']) => void;
}) {
  const data = useAppStore((s) => s.data);
  const sync = useAppStore((s) => s.sync);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const showToast = useAppStore((s) => s.showToast);

  const [messages, setMessages] = useState<MentorMessage[]>([
    {
      id: 'welcome',
      role: 'mentor',
      source: 'offline',
      text: `Hey ${data.settings.userName || 'Scholar'}! I read your live timetable, attendance, homework, exams & focus logs. Ask me anything — works 100% offline (or plug in your free Gemini API key in the gear icon for full AI chat!).`,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const envGeminiKey = (process.env.EXPO_PUBLIC_GEMINI_API_KEY || '').trim();
  const activeGeminiKey = (data.settings.geminiApiKey || envGeminiKey).trim();
  const [thinking, setThinking] = useState(false);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(data.settings.geminiApiKey || '');
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const send = async (textRaw: string) => {
    const q = textRaw.trim();
    if (!q || thinking) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const userMsg: MentorMessage = {
      id: createId('m_u'),
      role: 'user',
      source: 'offline',
      text: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setThinking(true);

    try {
      // Subtle natural thinking beat so response feels crisp & conversational
      await new Promise((r) => setTimeout(r, activeGeminiKey ? 50 : 280));
      const reply = await askMentor({
        data,
        question: q,
        isOnline: sync.isOnline,
        geminiApiKey: activeGeminiKey,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setMessages((prev) => [
        ...prev,
        {
          id: createId('m_a'),
          role: 'mentor',
          source: reply.source,
          text: reply.text,
          action: reply.action,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: createId('m_err'),
          role: 'mentor',
          source: 'offline',
          text: 'Could not reach AI right now — please try again in a second.',
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setThinking(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  useEffect(() => {
    if (visible && initialQuestion) {
      send(initialQuestion);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialQuestion]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.wrap, { backgroundColor: theme.bg }]}>
        <KeyboardSafe>
          {/* Sleek Midnight Navy Header matching Splash & Login screen DNA */}
          <View style={[styles.heroBar, { backgroundColor: theme.navy }]}>
            <View style={[styles.heroIcon, { borderColor: theme.heroBorder, backgroundColor: 'rgba(255,255,255,0.08)' }]}>
              <Ionicons name="sparkles" size={18} color={theme.heroAccent} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={styles.heroTitle}>AI Academic Mentor</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 1 }}>
                <PulseDot color={activeGeminiKey && sync.isOnline ? '#34D399' : theme.heroAccent} size={6} />
                <Text numberOfLines={1} style={styles.heroSub}>
                  {activeGeminiKey && sync.isOnline
                    ? 'Gemini Live + Your ScholarDrive Data'
                    : 'Smart Offline Engine (Zero Cost)'}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={() => setShowKeyBox((v) => !v)} style={styles.topIcon}>
              <Ionicons name="key-outline" size={18} color="#CBD5E1" />
            </TouchableOpacity>
            <TouchableOpacity onPress={onClose} style={styles.doneBtn}>
              <Text style={{ color: theme.heroSoftText, fontWeight: '800', fontSize: 13.5 }}>Done</Text>
            </TouchableOpacity>
          </View>

          {/* Optional BYOK Gemini API Key Drawer */}
          {showKeyBox ? (
            <FadeSlideIn style={{ paddingHorizontal: 14, paddingTop: 10 }}>
              <View style={[styles.keyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.text, marginBottom: 4 }}>
                  Optional: Plug in Free Gemini API Key (BYOK)
                </Text>
                <Text style={{ fontSize: 11, color: theme.textMuted, marginBottom: 8, lineHeight: 15 }}>
                  Stored only on your device. Leave empty to keep using the built-in 100% offline smart mentor!
                </Text>
                <LabeledInput
                  theme={theme}
                  label="Gemini API Key"
                  value={apiKeyInput}
                  onChangeText={setApiKeyInput}
                  autoCapitalize="none"
                  secureTextEntry
                  placeholder="AIza..."
                />
                <PrimaryButton
                  theme={theme}
                  label="Save AI Key"
                  icon="checkmark-circle"
                  onPress={() => {
                    updateSettings({ geminiApiKey: apiKeyInput.trim() || undefined });
                    setShowKeyBox(false);
                    showToast(apiKeyInput.trim() ? 'Gemini Live Mentor enabled!' : 'Switched to Offline Mentor.');
                  }}
                />
              </View>
            </FadeSlideIn>
          ) : null}

          {/* Messages */}
          <ScrollView
            ref={scrollRef}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            contentContainerStyle={{ padding: 14, paddingBottom: 18 }}
          >
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <FadeSlideIn key={m.id} offsetY={8} duration={190}>
                  <View
                    style={[
                      styles.bubble,
                      isUser
                        ? [styles.userBubble, { backgroundColor: theme.navy }]
                        : [styles.botBubble, { backgroundColor: theme.surface, borderColor: theme.borderLight }],
                    ]}
                  >
                    {!isUser ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 4 }}>
                        <Ionicons name="sparkles" size={12} color={m.source === 'gemini' ? '#059669' : theme.primary} />
                        <Badge
                          label={m.source === 'gemini' ? 'GEMINI AI' : 'SMART MENTOR'}
                          bg={m.source === 'gemini' ? theme.successSoft : theme.primarySoft}
                          fg={m.source === 'gemini' ? theme.success : theme.primary}
                        />
                      </View>
                    ) : null}
                    <Text selectable style={{ fontSize: 13.4, lineHeight: 19.5, color: isUser ? '#FFFFFF' : theme.text }}>
                      {m.text}
                    </Text>
                    {m.action ? (
                      <PressableScale
                        haptic
                        scaleTo={0.95}
                        onPress={() => {
                          onClose();
                          onNavigateAction(m.action!.target);
                        }}
                        style={[styles.actionPill, { backgroundColor: theme.primarySoft }]}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '800', color: theme.primary }}>
                          {m.action.label} →
                        </Text>
                      </PressableScale>
                    ) : null}
                  </View>
                </FadeSlideIn>
              );
            })}

            {thinking ? (
              <View style={[styles.bubble, styles.botBubble, { backgroundColor: theme.surface, borderColor: theme.borderLight, flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                <PulseDot color={theme.primary} size={8} />
                <Text style={{ fontSize: 12.5, color: theme.textMuted, fontWeight: '600' }}>Analyzing your schedule...</Text>
              </View>
            ) : null}
          </ScrollView>

          {/* Horizontal Quick Prompt Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 8, gap: 7 }}
            style={{ maxHeight: 42 }}
          >
            {MENTOR_QUICK_PROMPTS.map((p) => (
              <TouchableOpacity
                key={p}
                activeOpacity={0.75}
                onPress={() => send(p)}
                style={[styles.promptChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11.8, fontWeight: '700', color: theme.primary }}>{p}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Composer */}
          <View style={[styles.composer, { backgroundColor: theme.surface, borderTopColor: theme.borderLight }]}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ask anything about your classes, exams, or plan..."
              placeholderTextColor={theme.textMuted}
              returnKeyType="send"
              onSubmitEditing={() => send(input)}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
            />
            <PressableScale
              haptic
              scaleTo={0.9}
              onPress={() => send(input)}
              disabled={!input.trim() || thinking}
              style={[styles.sendBtn, { backgroundColor: theme.navy }]}
            >
              <Ionicons name="arrow-up" size={20} color={theme.heroAccent} />
            </PressableScale>
          </View>
        </KeyboardSafe>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  heroBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  heroIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 189, 248, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(125, 211, 252, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '900', letterSpacing: -0.2 },
  heroSub: { color: '#94A3B8', fontSize: 11, fontWeight: '600' },
  topIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  doneBtn: { paddingHorizontal: 6, paddingVertical: 4 },
  keyCard: { borderWidth: 1, borderRadius: 14, padding: 12 },
  bubble: {
    maxWidth: '88%',
    borderRadius: 16,
    paddingHorizontal: 13,
    paddingVertical: 10,
    marginBottom: 9,
  },
  userBubble: { alignSelf: 'flex-end', borderBottomRightRadius: 5 },
  botBubble: { alignSelf: 'flex-start', borderWidth: 1, borderBottomLeftRadius: 5 },
  actionPill: {
    alignSelf: 'flex-start',
    marginTop: 8,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  promptChip: {
    paddingHorizontal: 12,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    justifyContent: 'center',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  input: {
    flex: 1,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    paddingHorizontal: 15,
    fontSize: 13.5,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

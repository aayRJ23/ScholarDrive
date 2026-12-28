import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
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
  MentorImageAttachment,
  MentorMessage,
} from '../services/mentor';
import { useAppStore } from '../store/useAppStore';
import { AppTheme } from '../theme/theme';
import { createId } from '../utils/id';
import { FormattedText } from './FormattedText';
import { FadeSlideIn, KeyboardSafe, PressableScale, PulseDot } from './Motion';
import { Badge, LabeledInput, PrimaryButton } from './UI';

const THINKING_PHRASES = [
  'Thinking...',
  'Checking your schedule...',
  'Putting it together...',
  'Almost ready...',
];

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

  const envGeminiKey = (process.env.EXPO_PUBLIC_GEMINI_API_KEY || '').trim();
  const activeGeminiKey = (data.settings.geminiApiKey || envGeminiKey).trim();
  const [messages, setMessages] = useState<MentorMessage[]>([
    {
      id: 'welcome',
      role: 'mentor',
      source: activeGeminiKey && sync.isOnline ? 'gemini' : 'offline',
      text: activeGeminiKey
        ? `Hey ${data.settings.userName || 'Scholar'}! I have your live timetable, attendance, homework, exams & focus logs. Ask me anything OR tell me to do it — e.g. "Add ML homework due tomorrow 5pm urgent", "Mark CS501 present today", or "Set weekday biometric reminder at 9:15am"!`
        : `Hey ${data.settings.userName || 'Scholar'}! I read your live timetable, attendance, homework, exams & focus logs. Plug in a Gemini API key (key icon) for full live AI chat & actions!`,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [attachedImg, setAttachedImg] = useState<MentorImageAttachment | null>(null);
  const [thinking, setThinking] = useState(false);
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [showKeyBox, setShowKeyBox] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState(data.settings.geminiApiKey || '');
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  useEffect(() => {
    if (!thinking) {
      setPhraseIdx(0);
      return;
    }
    const timer = setInterval(() => {
      setPhraseIdx((i) => (i + 1) % THINKING_PHRASES.length);
    }, 1400);
    return () => clearInterval(timer);
  }, [thinking]);

  const pickImage = async (fromCamera: boolean) => {
    try {
      if (fromCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showToast('Camera permission is required to take a photo.');
          return;
        }
      }
      const res = fromCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.5, base64: true })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 0.5,
            base64: true,
          });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      if (!asset.base64) {
        showToast('Could not read image data — try another photo.');
        return;
      }
      Haptics.selectionAsync().catch(() => {});
      setAttachedImg({
        uri: asset.uri,
        base64: asset.base64,
        mimeType: asset.mimeType || 'image/jpeg',
      });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not attach image.');
    }
  };

  const openAttachMenu = () => {
    if (thinking) return;
    Alert.alert('Attach Image for AI Mentor', 'Snap a timetable, exam notice, whiteboard, or question.', [
      { text: 'Take Photo', onPress: () => pickImage(true) },
      { text: 'Choose from Photos', onPress: () => pickImage(false) },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const send = async (textRaw: string, skipImage = false) => {
    const imgToSend = skipImage ? null : attachedImg;
    const q = textRaw.trim() || (imgToSend ? 'Analyze this image and help me with it.' : '');
    if (!q || thinking) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    const userMsg: MentorMessage = {
      id: createId('m_u'),
      role: 'user',
      source: 'offline',
      text: q,
      imageUri: imgToSend?.uri,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    if (!skipImage) setAttachedImg(null);
    setThinking(true);

    try {
      // Read freshest store snapshot right before calling Gemini
      const st = useAppStore.getState();
      const reply = await askMentor({
        data: st.data,
        question: q,
        history: messages,
        isOnline: st.sync.isOnline,
        geminiApiKey: activeGeminiKey,
        driveConnected: Boolean(st.sync.account?.driveConnected),
        lastSyncedAt: st.sync.lastSyncedAt,
        image: imgToSend || undefined,
      });
      Haptics.notificationAsync(
        reply.source === 'error'
          ? Haptics.NotificationFeedbackType.Error
          : Haptics.NotificationFeedbackType.Success
      ).catch(() => {});
      setMessages((prev) => [
        ...prev,
        {
          id: createId('m_a'),
          role: 'mentor',
          source: reply.source,
          text: reply.text,
          action: reply.action,
          executedActions: reply.executedActions,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: createId('m_err'),
          role: 'mentor',
          source: 'error',
          text: `Could not reach Gemini right now: ${err instanceof Error ? err.message : 'Request failed.'}`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setThinking(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  const lastSeedRef = useRef<string | null>(null);
  const shouldSnapBottomRef = useRef(true);

  const snapToLatest = () => {
    scrollRef.current?.scrollToEnd({ animated: false });
  };

  useEffect(() => {
    if (!visible) {
      lastSeedRef.current = null;
      shouldSnapBottomRef.current = true;
      return;
    }
    shouldSnapBottomRef.current = true;
    // Jump immediately to the latest message on modal open (no visible slide!).
    requestAnimationFrame(() => snapToLatest());
    const t = setTimeout(() => snapToLatest(), 120);
    if (initialQuestion && lastSeedRef.current !== initialQuestion) {
      lastSeedRef.current = initialQuestion;
      send(initialQuestion);
    }
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, initialQuestion]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={[styles.wrap, { backgroundColor: theme.bg }]} edges={['top', 'left', 'right', 'bottom']}>
        <KeyboardSafe onKeyboardShow={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 90)}>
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
                    ? 'Gemini Live • Connected to your app'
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
            onLayout={() => {
              if (shouldSnapBottomRef.current) {
                snapToLatest();
              }
            }}
            onContentSizeChange={() => {
              if (shouldSnapBottomRef.current) {
                snapToLatest();
                shouldSnapBottomRef.current = false;
              }
            }}
            onScrollBeginDrag={() => {
              // User is manually scrolling up — never yank them back down!
              shouldSnapBottomRef.current = false;
            }}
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
                        <Ionicons
                          name={m.source === 'error' ? 'alert-circle' : 'sparkles'}
                          size={12}
                          color={
                            m.source === 'gemini'
                              ? '#059669'
                              : m.source === 'error'
                                ? theme.danger
                                : theme.primary
                          }
                        />
                        <Badge
                          label={
                            m.source === 'gemini'
                              ? 'GEMINI AI'
                              : m.source === 'error'
                                ? 'GEMINI ERROR'
                                : 'OFFLINE ENGINE'
                          }
                          bg={
                            m.source === 'gemini'
                              ? theme.successSoft
                              : m.source === 'error'
                                ? theme.dangerSoft
                                : theme.primarySoft
                          }
                          fg={
                            m.source === 'gemini'
                              ? theme.success
                              : m.source === 'error'
                                ? theme.danger
                                : theme.primary
                          }
                        />
                      </View>
                    ) : null}
                    {m.imageUri ? (
                      <Image
                        source={{ uri: m.imageUri }}
                        style={styles.bubbleImg}
                        resizeMode="cover"
                      />
                    ) : null}
                    <FormattedText
                      text={m.text}
                      baseStyle={{ fontSize: 13.5, lineHeight: 20, color: isUser ? '#FFFFFF' : theme.text }}
                      boldColor={isUser ? '#FFFFFF' : theme.text}
                      codeBg={isUser ? 'rgba(255,255,255,0.16)' : theme.surfaceAlt}
                      codeColor={isUser ? '#E0F2FE' : theme.primary}
                    />
                    {m.executedActions && m.executedActions.length > 0 ? (
                      <View style={{ marginTop: 8, gap: 5 }}>
                        {m.executedActions.map((act, idx) => (
                          <View
                            key={`${m.id}_act_${idx}`}
                            style={{
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 6,
                              paddingHorizontal: 9,
                              paddingVertical: 5,
                              borderRadius: 9,
                              backgroundColor: act.ok ? theme.successSoft : theme.dangerSoft,
                            }}
                          >
                            <Ionicons
                              name={act.ok ? 'checkmark-circle' : 'close-circle'}
                              size={14}
                              color={act.ok ? theme.success : theme.danger}
                            />
                            <Text
                              style={{
                                flex: 1,
                                fontSize: 11.5,
                                fontWeight: '700',
                                color: act.ok ? theme.success : theme.danger,
                              }}
                            >
                              {act.summary}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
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
              <FadeSlideIn offsetY={6} duration={180}>
                <View style={[styles.bubble, styles.botBubble, { backgroundColor: theme.surface, borderColor: theme.borderLight, flexDirection: 'row', alignItems: 'center', gap: 9 }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <PulseDot color={theme.primary} size={6} />
                    <PulseDot color={theme.heroAccent} size={6} />
                    <PulseDot color={theme.primary} size={6} />
                  </View>
                  <Text style={{ fontSize: 12.5, color: theme.textSecondary, fontWeight: '700' }}>
                    {activeGeminiKey && sync.isOnline ? THINKING_PHRASES[phraseIdx] : 'Analyzing your schedule...'}
                  </Text>
                </View>
              </FadeSlideIn>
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
                onPress={() => send(p, true)}
                style={[styles.promptChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
              >
                <Text style={{ fontSize: 11.8, fontWeight: '700', color: theme.primary }}>{p}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Attached Image Preview Strip */}
          {attachedImg ? (
            <FadeSlideIn offsetY={6} duration={160} style={{ paddingHorizontal: 14, paddingBottom: 6 }}>
              <View style={[styles.previewRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Image source={{ uri: attachedImg.uri }} style={styles.previewThumb} resizeMode="cover" />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12.2, fontWeight: '800', color: theme.text }}>Image attached</Text>
                  <Text numberOfLines={1} style={{ fontSize: 11, color: theme.textMuted }}>
                    Add a question or hit send to analyze
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setAttachedImg(null)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  style={[styles.previewClose, { backgroundColor: theme.surfaceAlt }]}
                >
                  <Ionicons name="close" size={16} color={theme.textSecondary} />
                </TouchableOpacity>
              </View>
            </FadeSlideIn>
          ) : null}

          {/* Composer */}
          <View style={[styles.composer, { backgroundColor: theme.surface, borderTopColor: theme.borderLight }]}>
            <TouchableOpacity
              onPress={openAttachMenu}
              activeOpacity={0.72}
              style={[
                styles.attachBtn,
                {
                  backgroundColor: attachedImg ? theme.primarySoft : theme.surfaceAlt,
                  borderColor: attachedImg ? theme.primary : theme.border,
                },
              ]}
            >
              <Ionicons
                name="image-outline"
                size={20}
                color={attachedImg ? theme.primary : theme.textSecondary}
              />
            </TouchableOpacity>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder={attachedImg ? 'Ask about this image...' : 'Ask anything or attach a photo...'}
              placeholderTextColor={theme.textMuted}
              returnKeyType="send"
              onSubmitEditing={() => send(input)}
              style={[styles.input, { backgroundColor: theme.surfaceAlt, color: theme.text, borderColor: theme.border }]}
            />
            <PressableScale
              haptic
              scaleTo={0.9}
              onPress={() => send(input)}
              disabled={(!input.trim() && !attachedImg) || thinking}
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
  attachBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleImg: {
    width: 210,
    height: 155,
    borderRadius: 12,
    marginBottom: 8,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 12,
    padding: 7,
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  previewClose: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

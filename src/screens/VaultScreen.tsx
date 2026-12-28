import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardSafe, PulseDot } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Card, Chip, EmptyState, LabeledInput, PrimaryButton } from '../components/UI';
import {
  authenticateWithBiometrics,
  decryptVaultText,
  encryptVaultText,
  saveVaultPin,
  verifyVaultPin,
} from '../services/encryption';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, useLayout } from '../theme/theme';
import { AttachmentMeta, VaultDoc, VoiceBookmark } from '../types/models';
import { formatDuration, formatRelativeTime } from '../utils/date';
import { createId, formatBytes } from '../utils/id';

export function VaultScreen({
  theme,
  onOpenDrawer,
  initialSection,
}: {
  theme: AppTheme;
  onOpenDrawer?: () => void;
  initialSection?: 'notes' | 'voice' | 'vault';
}) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const vaultUnlocked = useAppStore((s) => s.vaultUnlocked);
  const setVaultUnlocked = useAppStore((s) => s.setVaultUnlocked);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const addNote = useAppStore((s) => s.addNote);
  const updateNote = useAppStore((s) => s.updateNote);
  const deleteNote = useAppStore((s) => s.deleteNote);
  const addVoiceMemo = useAppStore((s) => s.addVoiceMemo);
  const deleteVoiceMemo = useAppStore((s) => s.deleteVoiceMemo);
  const addVaultDoc = useAppStore((s) => s.addVaultDoc);
  const deleteVaultDoc = useAppStore((s) => s.deleteVaultDoc);
  const showToast = useAppStore((s) => s.showToast);

  const [section, setSection] = useState<'notes' | 'voice' | 'vault'>(initialSection || 'notes');

  useEffect(() => {
    if (initialSection) setSection(initialSection);
  }, [initialSection]);

  // Note modal
  const [noteOpen, setNoteOpen] = useState(false);
  const [nTitle, setNTitle] = useState('');
  const [nBody, setNBody] = useState('');
  const [nTags, setNTags] = useState('');
  const [nSubId, setNSubId] = useState<string | undefined>(undefined);
  const [nAtts, setNAtts] = useState<AttachmentMeta[]>([]);

  // Voice Recorder (expo-audio SDK 58)
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [recTitle, setRecTitle] = useState('');
  const [recSubId, setRecSubId] = useState<string | undefined>(undefined);
  const [recBookmarks, setRecBookmarks] = useState<VoiceBookmark[]>([]);
  const [bmLabel, setBmLabel] = useState('Important point');
  const voicePlayerRef = useRef<ReturnType<typeof createAudioPlayer> | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (voicePlayerRef.current) {
        try {
          voicePlayerRef.current.remove();
        } catch {
          // ignore cleanup errors
        }
      }
    };
  }, []);

  // Vault PIN & Docs
  const [pinInput, setPinInput] = useState('');
  const [docOpen, setDocOpen] = useState(false);
  const [dTitle, setDTitle] = useState('');
  const [dType, setDType] = useState<VaultDoc['docType']>('aadhaar');
  const [dNumber, setDNumber] = useState('');
  const [dNotes, setDNotes] = useState('');
  const [dExpiry, setDExpiry] = useState('');
  const [dUri, setDUri] = useState<string | undefined>(undefined);
  const [revealed, setRevealed] = useState<Record<string, string>>({});

  // Attachments helpers
  const pickDocument = async (target: 'note' | 'vault') => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
      if (res.canceled || !res.assets?.[0]) return;
      const a = res.assets[0];
      if (target === 'note') {
        setNAtts((prev) => [
          ...prev,
          {
            id: createId('att'),
            name: a.name,
            mimeType: a.mimeType || 'application/octet-stream',
            size: a.size || 0,
            localUri: a.uri,
            createdAt: new Date().toISOString(),
          },
        ]);
        showToast(`Attached: ${a.name}`);
      } else {
        setDUri(a.uri);
        if (!dTitle.trim()) setDTitle(a.name);
        showToast(`Selected secure doc: ${a.name}`);
      }
    } catch {
      showToast('Could not open document picker.');
    }
  };

  const pickPhoto = async (target: 'note' | 'vault') => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85 });
      if (res.canceled || !res.assets?.[0]) return;
      const img = res.assets[0];
      const name = img.fileName || `photo_${Date.now()}.jpg`;
      if (target === 'note') {
        setNAtts((prev) => [
          ...prev,
          {
            id: createId('att'),
            name,
            mimeType: img.mimeType || 'image/jpeg',
            size: img.fileSize || 0,
            localUri: img.uri,
            createdAt: new Date().toISOString(),
          },
        ]);
      } else {
        setDUri(img.uri);
      }
      showToast('Image attached!');
    } catch {
      showToast('Could not open photo library.');
    }
  };

  const shareFile = async (uri?: string, fallbackText?: string) => {
    try {
      if (uri && (await Sharing.isAvailableAsync())) {
        await Sharing.shareAsync(uri);
        return;
      }
      if (fallbackText) {
        Alert.alert('Share Preview', fallbackText);
      } else {
        showToast('No local file attached to share.');
      }
    } catch {
      showToast('Sharing unavailable on this device.');
    }
  };

  const saveNote = () => {
    if (!nTitle.trim()) {
      showToast('Enter a note title.');
      return;
    }
    addNote({
      title: nTitle.trim(),
      content: nBody.trim(),
      subjectId: nSubId,
      tags: nTags
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
      pinned: false,
      attachments: nAtts,
    });
    setNTitle('');
    setNBody('');
    setNTags('');
    setNAtts([]);
    setNoteOpen(false);
    showToast('Note saved locally (queued for Drive sync)!');
  };

  // Voice recording controls
  const startRecording = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        showToast('Microphone permission required to record lectures.');
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      setRecBookmarks([]);
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      showToast('Unable to start recorder.');
    }
  };

  const stopAndSaveRecording = async () => {
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const uri = recorder.uri || undefined;
      const dur = Math.max(1, Math.round((recState.durationMillis || 0) / 1000));
      addVoiceMemo({
        title: recTitle.trim() || `Lecture Memo (${new Date().toLocaleTimeString().slice(0, 5)})`,
        subjectId: recSubId,
        durationSec: dur,
        localUri: uri,
        mimeType: 'audio/m4a',
        bookmarks: recBookmarks,
      });
      setRecTitle('');
      setRecBookmarks([]);
      showToast('Voice memo saved with bookmarks!');
    } catch {
      showToast('Error saving recording.');
    }
  };

  const addBookmarkNow = () => {
    const sec = Math.round((recState.durationMillis || 0) / 1000);
    setRecBookmarks((prev) => [
      ...prev,
      { id: createId('bm'), timeSec: sec, label: bmLabel.trim() || 'Key point' },
    ]);
    showToast(`Bookmarked at ${formatDuration(sec)}`);
  };

  const togglePlayVoice = async (id: string, uri?: string) => {
    if (!uri) {
      showToast('Audio file is not stored on this device.');
      return;
    }
    try {
      if (voicePlayerRef.current) {
        voicePlayerRef.current.pause();
        voicePlayerRef.current.remove();
        voicePlayerRef.current = null;
      }
      if (playingId === id) {
        setPlayingId(null);
        return;
      }
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      const player = createAudioPlayer({ uri });
      voicePlayerRef.current = player;
      setPlayingId(id);
      player.play();
    } catch {
      showToast('Playback failed.');
      setPlayingId(null);
    }
  };

  // Vault Security
  const unlockWithPin = async () => {
    if (pinInput.trim().length < 4) {
      showToast('Enter a 4+ digit PIN.');
      return;
    }
    if (!data.settings.vaultPinHash) {
      const hash = await saveVaultPin(pinInput.trim());
      updateSettings({ vaultPinHash: hash });
      setVaultUnlocked(true);
      setPinInput('');
      showToast('Vault PIN created & unlocked!');
      return;
    }
    const ok = await verifyVaultPin(pinInput.trim(), data.settings.vaultPinHash);
    if (ok) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setVaultUnlocked(true);
      setPinInput('');
      showToast('Vault unlocked.');
    } else {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      showToast('Incorrect PIN — try again.');
    }
  };

  const unlockWithFaceId = async () => {
    const res = await authenticateWithBiometrics('Unlock ScholarDrive Encrypted Vault');
    if (res.success) {
      setVaultUnlocked(true);
      showToast('Unlocked with biometrics!');
    } else if (res.error) {
      showToast(res.error);
    }
  };

  const saveVaultDoc = async () => {
    if (!dTitle.trim()) {
      showToast('Enter a document label.');
      return;
    }
    const secretPayload = JSON.stringify({
      docNumber: dNumber.trim(),
      notes: dNotes.trim(),
      localUri: dUri,
    });
    const encryptedPayload = await encryptVaultText(secretPayload);
    const digits = dNumber.replace(/\s+/g, '');
    const masked =
      digits.length > 4
        ? `${'X'.repeat(Math.min(8, digits.length - 4))}${digits.slice(-4)}`
        : digits
          ? '****'
          : undefined;

    addVaultDoc({
      title: dTitle.trim(),
      docType: dType,
      docNumberMasked: masked,
      encryptedPayload,
      localUri: dUri,
      isEncryptedOnDrive: true,
      expiryDate: dExpiry.trim() || undefined,
    });
    setDTitle('');
    setDNumber('');
    setDNotes('');
    setDExpiry('');
    setDUri(undefined);
    setDocOpen(false);
    showToast('Encrypted with AES-256 & stored safely!');
  };

  const toggleRevealSecret = async (doc: VaultDoc) => {
    if (revealed[doc.id]) {
      setRevealed((p) => {
        const next = { ...p };
        delete next[doc.id];
        return next;
      });
      return;
    }
    if (!doc.encryptedPayload) return;
    const raw = await decryptVaultText(doc.encryptedPayload);
    if (!raw) {
      showToast('Could not decrypt — verify device key.');
      return;
    }
    try {
      const parsed = JSON.parse(raw) as { docNumber?: string; notes?: string };
      setRevealed((p) => ({
        ...p,
        [doc.id]: `${parsed.docNumber ? `Number: ${parsed.docNumber}\n` : ''}${parsed.notes || 'No extra notes.'}`,
      }));
    } catch {
      setRevealed((p) => ({ ...p, [doc.id]: raw }));
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        scrollEventThrottle={16}
        contentContainerStyle={[styles.scroll, isTablet && { paddingHorizontal: 22 }]}
      >
        <ScreenHeader
          theme={theme}
          title="Vault & Notes"
          subtitle="Notes, voice bookmarks & AES-256 IDs"
          action={
            section === 'notes'
              ? { label: 'Note', icon: 'add', onPress: () => setNoteOpen(true) }
              : section === 'vault' && vaultUnlocked
                ? { label: 'Add ID', icon: 'lock-closed', onPress: () => setDocOpen(true) }
                : undefined
          }
          onOpenProfile={onOpenDrawer}
          avatarLetter={data.settings.userName}
        />

        <View style={{ flexDirection: 'row', marginBottom: 10 }}>
          <Chip theme={theme} label={`Notes (${data.notes.length})`} selected={section === 'notes'} onPress={() => setSection('notes')} />
          <Chip theme={theme} label={`Voice (${data.voiceMemos.length})`} selected={section === 'voice'} onPress={() => setSection('voice')} />
          <Chip theme={theme} label={`🔒 Vault (${data.vaultDocs.length})`} selected={section === 'vault'} onPress={() => setSection('vault')} />
        </View>

        {/* NOTES */}
        {section === 'notes' ? (
          data.notes.length === 0 ? (
            <EmptyState
              theme={theme}
              icon="document-text-outline"
              title="No notes saved yet"
              subtitle="Store text, markdown, professor PDFs, whiteboard photos & share them out anytime."
              actionLabel="Create First Note"
              onAction={() => setNoteOpen(true)}
            />
          ) : (
            data.notes.map((n) => {
              const sub = data.subjects.find((s) => s.id === n.subjectId);
              return (
                <Card key={n.id} theme={theme} style={{ marginBottom: 9 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                    {n.pinned ? <Ionicons name="pin" size={14} color={theme.warning} /> : null}
                    {sub ? <Badge label={sub.code} bg={sub.color} fg="#FFFFFF" /> : null}
                    <Text style={{ fontSize: 11, color: theme.textMuted }}>{formatRelativeTime(n.updatedAt)}</Text>
                    <View style={{ flex: 1 }} />
                    <TouchableOpacity onPress={() => updateNote(n.id, { pinned: !n.pinned })}>
                      <Ionicons name={n.pinned ? 'pin' : 'pin-outline'} size={17} color={theme.textSecondary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => shareFile(n.attachments[0]?.localUri, `${n.title}\n\n${n.content}`)}>
                      <Ionicons name="share-outline" size={17} color={theme.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => deleteNote(n.id)}>
                      <Ionicons name="trash-outline" size={17} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: theme.text }}>{n.title}</Text>
                  <Text style={{ fontSize: 12.8, color: theme.textSecondary, marginTop: 4, lineHeight: 19 }}>
                    {n.content}
                  </Text>
                  {n.attachments.length > 0 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {n.attachments.map((att) => (
                        <TouchableOpacity
                          key={att.id}
                          onPress={() => shareFile(att.localUri)}
                          style={[styles.attChip, { backgroundColor: theme.primarySoft }]}
                        >
                          <Ionicons name="attach" size={13} color={theme.primary} />
                          <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: theme.primary, maxWidth: 160 }}>
                            {att.name} ({formatBytes(att.size)})
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                </Card>
              );
            })
          )
        ) : section === 'voice' ? (
          /* VOICE RECORDER */
          <>
            <Card theme={theme} style={{ marginBottom: 10, alignItems: 'center' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                {recState.isRecording ? <PulseDot color={theme.danger} size={9} /> : null}
                <Text style={{ fontSize: 13, fontWeight: '800', color: recState.isRecording ? theme.danger : theme.text }}>
                  {recState.isRecording ? 'RECORDING LECTURE...' : 'Lecture & Quick Voice Recorder'}
                </Text>
              </View>
              <Text style={{ fontSize: 34, fontWeight: '900', color: theme.text, marginVertical: 6, fontVariant: ['tabular-nums'] }}>
                {formatDuration(Math.round((recState.durationMillis || 0) / 1000))}
              </Text>
              <View style={{ width: '100%' }}>
                <LabeledInput theme={theme} label="Title (optional)" value={recTitle} onChangeText={setRecTitle} placeholder="e.g. Algorithms Lec 12 — Network Flow" />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignSelf: 'flex-start', marginBottom: 8 }}>
                {data.subjects.map((s) => (
                  <Chip key={s.id} theme={theme} label={s.code} selected={recSubId === s.id} color={s.color} onPress={() => setRecSubId(s.id)} />
                ))}
              </View>
              {recState.isRecording ? (
                <View style={{ width: '100%', gap: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <View style={{ flex: 1 }}>
                      <LabeledInput theme={theme} label="Bookmark Note" value={bmLabel} onChangeText={setBmLabel} placeholder="Exam hint!" />
                    </View>
                    <PrimaryButton theme={theme} label="Mark" icon="bookmark" variant="secondary" onPress={addBookmarkNow} style={{ alignSelf: 'center', marginTop: 8 }} />
                  </View>
                  <PrimaryButton theme={theme} label="Stop & Save Memo" icon="stop-circle" variant="danger" onPress={stopAndSaveRecording} />
                </View>
              ) : (
                <PrimaryButton theme={theme} label="Start Recording" icon="mic" onPress={startRecording} style={{ width: '100%' }} />
              )}
              {recBookmarks.length > 0 ? (
                <Text style={{ fontSize: 11.5, color: theme.accent, marginTop: 6 }}>
                  {recBookmarks.length} live bookmark(s) added: {recBookmarks.map((b) => formatDuration(b.timeSec)).join(', ')}
                </Text>
              ) : null}
            </Card>

            {data.voiceMemos.length === 0 ? (
              <EmptyState theme={theme} icon="mic-outline" title="No voice memos yet" subtitle="Record lectures and drop live timestamp bookmarks for exam hints!" />
            ) : (
              data.voiceMemos.map((v) => (
                <Card key={v.id} theme={theme} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <TouchableOpacity
                      onPress={() => togglePlayVoice(v.id, v.localUri)}
                      style={[styles.playCircle, { backgroundColor: theme.primary }]}
                    >
                      <Ionicons name={playingId === v.id ? 'pause' : 'play'} size={18} color="#FFF" />
                    </TouchableOpacity>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: theme.text }}>{v.title}</Text>
                      <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                        {formatDuration(v.durationSec)} • {formatRelativeTime(v.createdAt)}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => shareFile(v.localUri)}>
                      <Ionicons name="share-outline" size={18} color={theme.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => deleteVoiceMemo(v.id)}>
                      <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                  {v.bookmarks.length > 0 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 8 }}>
                      {v.bookmarks.map((b) => (
                        <Badge key={b.id} label={`${formatDuration(b.timeSec)} • ${b.label}`} bg={theme.accentSoft} fg={theme.accent} />
                      ))}
                    </View>
                  ) : null}
                </Card>
              ))
            )}
          </>
        ) : !vaultUnlocked ? (
          /* LOCKED ENCRYPTED VAULT */
          <Card theme={theme} style={{ padding: 20, alignItems: 'center' }}>
            <Ionicons name="shield-checkmark" size={44} color={theme.primary} />
            <Text style={{ fontSize: 18, fontWeight: '900', color: theme.text, marginTop: 8 }}>
              AES-256 Encrypted Personal Vault
            </Text>
            <Text style={{ fontSize: 12.5, color: theme.textMuted, textAlign: 'center', marginTop: 4, lineHeight: 18 }}>
              Store Aadhaar, PAN, ID cards, bank info &amp; marksheets safely. Numbers &amp; notes are encrypted client-side before syncing to Google Drive!
            </Text>
            <View style={{ width: '100%', marginTop: 14 }}>
              <LabeledInput
                theme={theme}
                label={data.settings.vaultPinHash ? 'Enter Vault PIN' : 'Create a New Vault PIN (4+ digits)'}
                value={pinInput}
                onChangeText={setPinInput}
                keyboardType="numeric"
                secureTextEntry
                placeholder="••••"
              />
            </View>
            <PrimaryButton theme={theme} label={data.settings.vaultPinHash ? 'Unlock with PIN' : 'Set PIN & Unlock'} icon="key" onPress={unlockWithPin} style={{ width: '100%' }} />
            <PrimaryButton theme={theme} label="Unlock with Face ID / Biometrics" icon="finger-print" variant="secondary" onPress={unlockWithFaceId} style={{ width: '100%', marginTop: 8 }} />
          </Card>
        ) : (
          /* UNLOCKED VAULT */
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Badge label="UNLOCKED • AES-256 ACTIVE" bg={theme.successSoft} fg={theme.success} />
              <TouchableOpacity onPress={() => { setVaultUnlocked(false); setRevealed({}); }}>
                <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 13 }}>Lock Now</Text>
              </TouchableOpacity>
            </View>
            {data.vaultDocs.length === 0 ? (
              <EmptyState
                theme={theme}
                icon="shield-outline"
                title="Vault is empty"
                subtitle="Tap 'Add ID' to securely store Aadhaar, PAN, Student ID, or urgent certificates."
                actionLabel="Add Secure Document"
                onAction={() => setDocOpen(true)}
              />
            ) : (
              data.vaultDocs.map((doc) => (
                <Card key={doc.id} theme={theme} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="document-lock-outline" size={22} color={theme.primary} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14.5, fontWeight: '800', color: theme.text }}>{doc.title}</Text>
                      <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                        {doc.docType.toUpperCase()}
                        {doc.docNumberMasked ? ` • ${doc.docNumberMasked}` : ''}
                        {doc.expiryDate ? ` • Exp ${doc.expiryDate}` : ''}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => toggleRevealSecret(doc)}>
                      <Ionicons name={revealed[doc.id] ? 'eye-off-outline' : 'eye-outline'} size={19} color={theme.primary} />
                    </TouchableOpacity>
                    {doc.localUri ? (
                      <TouchableOpacity onPress={() => shareFile(doc.localUri)}>
                        <Ionicons name="share-outline" size={18} color={theme.accent} />
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity onPress={() => deleteVaultDoc(doc.id)}>
                      <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                  {revealed[doc.id] ? (
                    <View style={{ backgroundColor: theme.surfaceAlt, padding: 8, borderRadius: 8, marginTop: 8 }}>
                      <Text selectable style={{ fontSize: 12.5, color: theme.text, fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) }}>
                        {revealed[doc.id]}
                      </Text>
                    </View>
                  ) : null}
                </Card>
              ))
            )}
          </>
        )}
        <View style={{ height: 30 }} />
      </ScrollView>

      {/* Add Note Modal */}
      <Modal visible={noteOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setNoteOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>New Note &amp; Attachments</Text>
            <TouchableOpacity onPress={() => setNoteOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <LabeledInput theme={theme} label="Title" value={nTitle} onChangeText={setNTitle} placeholder="e.g. FastCool Paper Summary" />
            <LabeledInput theme={theme} label="Content / Markdown" value={nBody} onChangeText={setNBody} multiline placeholder="Write notes freely..." />
            <LabeledInput theme={theme} label="Tags (comma-separated)" value={nTags} onChangeText={setNTags} placeholder="exam, important, lecture" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Link Subject</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              <Chip theme={theme} label="General" selected={!nSubId} onPress={() => setNSubId(undefined)} />
              {data.subjects.map((s) => (
                <Chip key={s.id} theme={theme} label={s.code} selected={nSubId === s.id} color={s.color} onPress={() => setNSubId(s.id)} />
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <PrimaryButton theme={theme} label="Attach PDF / File" icon="document-attach-outline" variant="secondary" onPress={() => pickDocument('note')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Attach Photo" icon="image-outline" variant="secondary" onPress={() => pickPhoto('note')} style={{ flex: 1 }} />
            </View>
            {nAtts.map((a) => (
              <Text key={a.id} style={{ fontSize: 12, color: theme.primary, marginBottom: 4 }}>
                📎 {a.name} ({formatBytes(a.size)})
              </Text>
            ))}
            <PrimaryButton theme={theme} label="Save Note" icon="checkmark-circle" onPress={saveNote} style={{ marginTop: 8 }} />
          </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>

      {/* Add Vault Doc Modal */}
      <Modal visible={docOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setDocOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>Add Encrypted Document</Text>
            <TouchableOpacity onPress={() => setDocOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <LabeledInput theme={theme} label="Document Label" value={dTitle} onChangeText={setDTitle} placeholder="e.g. Aadhaar Card / PAN / Student ID" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: theme.textSecondary, marginBottom: 6 }}>Type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginBottom: 10 }}>
              {(['aadhaar', 'pan', 'id_card', 'marksheet', 'bank', 'certificate', 'ticket', 'other'] as VaultDoc['docType'][]).map((t) => (
                <Chip key={t} theme={theme} label={t.toUpperCase()} selected={dType === t} onPress={() => setDType(t)} />
              ))}
            </View>
            <LabeledInput theme={theme} label="ID / Card Number (AES-256 encrypted!)" value={dNumber} onChangeText={setDNumber} placeholder="Stored encrypted & masked" />
            <LabeledInput theme={theme} label="Expiry Date (opt.)" value={dExpiry} onChangeText={setDExpiry} placeholder="YYYY-MM-DD" />
            <LabeledInput theme={theme} label="Private Notes (encrypted)" value={dNotes} onChangeText={setDNotes} multiline placeholder="e.g. Issue office, emergency contact..." />
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
              <PrimaryButton theme={theme} label="Attach File" icon="document-attach-outline" variant="secondary" onPress={() => pickDocument('vault')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Attach Photo" icon="image-outline" variant="secondary" onPress={() => pickPhoto('vault')} style={{ flex: 1 }} />
            </View>
            {dUri ? <Text style={{ fontSize: 11.5, color: theme.success, marginBottom: 8 }}>✓ File attached locally</Text> : null}
            <PrimaryButton theme={theme} label="Encrypt & Save to Vault" icon="shield-checkmark" onPress={saveVaultDoc} />
          </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 30 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  title: { fontSize: 22, fontWeight: '900', letterSpacing: -0.4 },
  sub: { fontSize: 12, marginTop: 1 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  attChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  playCircle: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 },
});

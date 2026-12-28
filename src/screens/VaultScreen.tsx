import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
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
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FadeSlideIn, KeyboardSafe, PulseDot } from '../components/Motion';
import { ScreenHeader } from '../components/ScreenHeader';
import { Badge, Card, Chip, EmptyState, LabeledInput, PrimaryButton, SegmentedBar } from '../components/UI';
import {
  authenticateWithBiometrics,
  decryptVaultText,
  encryptVaultText,
  exportVaultRecoveryKey,
  importVaultRecoveryKey,
  saveVaultPin,
  verifyVaultPin,
} from '../services/encryption';
import { downloadBinaryFileFromDrive, uploadBinaryFileToDrive } from '../services/googleDrive';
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
  const updateVoiceMemo = useAppStore((s) => s.updateVoiceMemo);
  const deleteVoiceMemo = useAppStore((s) => s.deleteVoiceMemo);
  const addVaultDoc = useAppStore((s) => s.addVaultDoc);
  const updateVaultDoc = useAppStore((s) => s.updateVaultDoc);
  const deleteVaultDoc = useAppStore((s) => s.deleteVaultDoc);
  const sync = useAppStore((s) => s.sync);
  const syncNow = useAppStore((s) => s.syncNow);
  const showToast = useAppStore((s) => s.showToast);

  const [section, setSection] = useState<'notes' | 'voice' | 'vault'>(initialSection || 'notes');
  const [refreshing, setRefreshing] = useState(false);
  const [transferBusy, setTransferBusy] = useState<string | null>(null);
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [importKeyText, setImportKeyText] = useState('');

  const onRefresh = async () => {
    setRefreshing(true);
    const res = await syncNow('manual');
    setRefreshing(false);
    if (!res.ok) showToast(res.message);
  };

  const canUploadToDrive = Boolean(sync.account?.driveConnected && sync.isOnline);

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

  const scanWithCamera = async (target: 'note' | 'vault') => {
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        showToast('Camera permission required to scan documents.');
        return;
      }
      const res = await ImagePicker.launchCameraAsync({ quality: 0.8 });
      if (res.canceled || !res.assets?.[0]) return;
      const img = res.assets[0];
      const name = img.fileName || `scan_${Date.now()}.jpg`;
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
        if (!dTitle.trim()) setDTitle(name);
      }
      showToast('Scan captured!');
    } catch {
      showToast('Camera unavailable on this device.');
    }
  };

  const openOrDownloadDriveFile = async (opts: {
    id: string;
    localUri?: string;
    driveFileId?: string;
    fileName: string;
    onDownloaded?: (uri: string) => void;
  }) => {
    if (opts.localUri) {
      await shareFile(opts.localUri);
      return;
    }
    if (!opts.driveFileId || !sync.account?.driveConnected || !sync.isOnline) {
      showToast('Connect Google Drive online to download this file.');
      return;
    }
    setTransferBusy(opts.id);
    try {
      const uri = await downloadBinaryFileFromDrive(sync.account, opts.driveFileId, opts.fileName);
      opts.onDownloaded?.(uri);
      await shareFile(uri);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Download failed.');
    } finally {
      setTransferBusy(null);
    }
  };

  const uploadVoiceMemoNow = async (vmId: string, localUri: string | undefined, title: string) => {
    if (!localUri) {
      showToast('No local audio file to upload.');
      return;
    }
    if (!canUploadToDrive || !sync.account) {
      showToast('Connect Google Drive online first.');
      return;
    }
    setTransferBusy(vmId);
    try {
      const res = await uploadBinaryFileToDrive(sync.account, {
        localUri,
        fileName: `${title.replace(/\s+/g, '_')}.m4a`,
        mimeType: 'audio/m4a',
        subfolder: 'VoiceMemos',
      });
      updateVoiceMemo(vmId, { driveFileId: res.driveFileId });
      showToast('Voice memo uploaded to ScholarDrive/VoiceMemos!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setTransferBusy(null);
    }
  };

  const uploadNoteAttachmentNow = async (noteId: string, att: AttachmentMeta) => {
    if (!att.localUri || !canUploadToDrive || !sync.account) {
      showToast('Connect Google Drive online first.');
      return;
    }
    setTransferBusy(att.id);
    try {
      const res = await uploadBinaryFileToDrive(sync.account, {
        localUri: att.localUri,
        fileName: att.name,
        mimeType: att.mimeType,
        subfolder: 'Courses',
        existingFileId: att.driveFileId,
      });
      const targetNote = data.notes.find((x) => x.id === noteId);
      if (targetNote) {
        updateNote(noteId, {
          attachments: targetNote.attachments.map((a) =>
            a.id === att.id ? { ...a, driveFileId: res.driveFileId } : a
          ),
        });
      }
      showToast(`Uploaded "${att.name}" to Drive!`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setTransferBusy(null);
    }
  };

  const uploadVaultDocFileNow = async (doc: VaultDoc) => {
    if (!doc.localUri || !canUploadToDrive || !sync.account) {
      showToast('Connect Google Drive online first.');
      return;
    }
    setTransferBusy(doc.id);
    try {
      const res = await uploadBinaryFileToDrive(sync.account, {
        localUri: doc.localUri,
        fileName: `${doc.title.replace(/\s+/g, '_')}_${doc.docType}`,
        mimeType: 'application/octet-stream',
        subfolder: 'Vault_Encrypted',
        existingFileId: doc.driveFileId,
      });
      updateVaultDoc(doc.id, { driveFileId: res.driveFileId });
      showToast('Document uploaded to ScholarDrive/Vault_Encrypted!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setTransferBusy(null);
    }
  };

  const saveNote = async () => {
    if (!nTitle.trim()) {
      showToast('Enter a note title.');
      return;
    }
    let finalAtts = nAtts;
    // Feature #1: Auto-upload attached PDFs/photos directly to ScholarDrive/Courses/ when connected!
    if (canUploadToDrive && sync.account && nAtts.length > 0) {
      setTransferBusy('saving_note');
      const uploaded: AttachmentMeta[] = [];
      for (const att of nAtts) {
        if (att.localUri && !att.driveFileId) {
          try {
            const res = await uploadBinaryFileToDrive(sync.account, {
              localUri: att.localUri,
              fileName: att.name,
              mimeType: att.mimeType,
              subfolder: 'Courses',
            });
            uploaded.push({ ...att, driveFileId: res.driveFileId });
          } catch {
            uploaded.push(att);
          }
        } else {
          uploaded.push(att);
        }
      }
      finalAtts = uploaded;
      setTransferBusy(null);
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
      attachments: finalAtts,
    });
    const uploadedCount = finalAtts.filter((a) => Boolean(a.driveFileId)).length;
    setNTitle('');
    setNBody('');
    setNTags('');
    setNAtts([]);
    setNoteOpen(false);
    showToast(
      uploadedCount > 0
        ? `Note saved & ${uploadedCount} file${uploadedCount === 1 ? '' : 's'} uploaded to Drive!`
        : 'Note saved!'
    );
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
      const memoTitle = recTitle.trim() || `Lecture Memo (${new Date().toLocaleTimeString().slice(0, 5)})`;
      let driveFileId: string | undefined;
      if (canUploadToDrive && sync.account && uri) {
        try {
          const up = await uploadBinaryFileToDrive(sync.account, {
            localUri: uri,
            fileName: `${memoTitle.replace(/\s+/g, '_')}.m4a`,
            mimeType: 'audio/m4a',
            subfolder: 'VoiceMemos',
          });
          driveFileId = up.driveFileId;
        } catch {
          // Saved locally — user can tap cloud icon to retry upload anytime
        }
      }
      addVoiceMemo({
        title: memoTitle,
        subjectId: recSubId,
        durationSec: dur,
        localUri: uri,
        driveFileId,
        mimeType: 'audio/m4a',
        bookmarks: recBookmarks,
      });
      setRecTitle('');
      setRecBookmarks([]);
      showToast(driveFileId ? 'Voice memo saved & uploaded to Drive!' : 'Voice memo saved with bookmarks!');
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
    let encryptedPayload: string;
    try {
      encryptedPayload = await encryptVaultText(secretPayload);
    } catch (err) {
      Alert.alert(
        'Vault Key Unavailable',
        err instanceof Error ? err.message : 'Could not access device Keychain to encrypt this document.'
      );
      return;
    }
    const digits = dNumber.replace(/\s+/g, '');
    const masked =
      digits.length > 4
        ? `${'X'.repeat(Math.min(8, digits.length - 4))}${digits.slice(-4)}`
        : digits
          ? '****'
          : undefined;

    let driveFileId: string | undefined;
    if (canUploadToDrive && sync.account && dUri) {
      try {
        const up = await uploadBinaryFileToDrive(sync.account, {
          localUri: dUri,
          fileName: `${dTitle.trim().replace(/\s+/g, '_')}_${dType}`,
          mimeType: 'application/octet-stream',
          subfolder: 'Vault_Encrypted',
        });
        driveFileId = up.driveFileId;
      } catch {
        // user can retry upload via cloud icon
      }
    }

    addVaultDoc({
      title: dTitle.trim(),
      docType: dType,
      docNumberMasked: masked,
      encryptedPayload,
      localUri: dUri,
      driveFileId,
      isEncryptedOnDrive: true,
      expiryDate: dExpiry.trim() || undefined,
    });
    setDTitle('');
    setDNumber('');
    setDNotes('');
    setDExpiry('');
    setDUri(undefined);
    setDocOpen(false);
    showToast(driveFileId ? 'Encrypted & uploaded to Drive Vault!' : 'Encrypted with AES-256 & stored safely!');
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
    let raw: string | null = null;
    try {
      raw = await decryptVaultText(doc.encryptedPayload);
    } catch {
      raw = null;
    }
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
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
        }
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

        <SegmentedBar
          theme={theme}
          value={section}
          onChange={setSection}
          options={[
            { key: 'notes', label: `Notes (${data.notes.length})` },
            { key: 'voice', label: `Voice (${data.voiceMemos.length})` },
            { key: 'vault', label: `ID Vault (${data.vaultDocs.length})` },
          ]}
        />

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
            data.notes.map((n, idx) => {
              const sub = data.subjects.find((s) => s.id === n.subjectId);
              return (
                <FadeSlideIn key={n.id} delayMs={Math.min(180, idx * 35)}>
                <Card theme={theme} style={{ marginBottom: 9 }}>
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
                        <View key={att.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <TouchableOpacity
                            onPress={() =>
                              openOrDownloadDriveFile({
                                id: att.id,
                                localUri: att.localUri,
                                driveFileId: att.driveFileId,
                                fileName: att.name,
                                onDownloaded: (uri) =>
                                  updateNote(n.id, {
                                    attachments: n.attachments.map((x) =>
                                      x.id === att.id ? { ...x, localUri: uri } : x
                                    ),
                                  }),
                              })
                            }
                            style={[styles.attChip, { backgroundColor: theme.primarySoft }]}
                          >
                            <Ionicons
                              name={att.driveFileId ? 'cloud-done' : 'attach'}
                              size={13}
                              color={att.driveFileId ? theme.success : theme.primary}
                            />
                            <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: theme.primary, maxWidth: 150 }}>
                              {transferBusy === att.id ? 'Syncing…' : `${att.name} (${formatBytes(att.size)})`}
                            </Text>
                          </TouchableOpacity>
                          {!att.driveFileId && att.localUri && canUploadToDrive ? (
                            <TouchableOpacity onPress={() => uploadNoteAttachmentNow(n.id, att)}>
                              <Ionicons name="cloud-upload-outline" size={16} color={theme.primary} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  ) : null}
                </Card>
                </FadeSlideIn>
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
                        {v.driveFileId ? ' • Drive ✓' : ''}
                      </Text>
                    </View>
                    {!v.driveFileId && v.localUri && canUploadToDrive ? (
                      <TouchableOpacity onPress={() => uploadVoiceMemoNow(v.id, v.localUri, v.title)}>
                        <Ionicons name="cloud-upload-outline" size={18} color={theme.primary} />
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      onPress={() =>
                        openOrDownloadDriveFile({
                          id: v.id,
                          localUri: v.localUri,
                          driveFileId: v.driveFileId,
                          fileName: `${v.title}.m4a`,
                          onDownloaded: (uri) => updateVoiceMemo(v.id, { localUri: uri }),
                        })
                      }
                    >
                      <Ionicons name={v.localUri ? 'share-outline' : 'cloud-download-outline'} size={18} color={theme.primary} />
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
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
              <Badge label="UNLOCKED • AUTO-LOCKS" bg={theme.successSoft} fg={theme.success} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <TouchableOpacity onPress={() => setKeyModalOpen(true)}>
                  <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 12.5 }}>Key Backup</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => { setVaultUnlocked(false); setRevealed({}); }}>
                  <Text style={{ color: theme.danger, fontWeight: '700', fontSize: 12.5 }}>Lock Now</Text>
                </TouchableOpacity>
              </View>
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
                        {doc.driveFileId ? ' • Drive ✓' : ''}
                      </Text>
                    </View>
                    <TouchableOpacity onPress={() => toggleRevealSecret(doc)}>
                      <Ionicons name={revealed[doc.id] ? 'eye-off-outline' : 'eye-outline'} size={19} color={theme.primary} />
                    </TouchableOpacity>
                    {!doc.driveFileId && doc.localUri && canUploadToDrive ? (
                      <TouchableOpacity onPress={() => uploadVaultDocFileNow(doc)}>
                        <Ionicons name="cloud-upload-outline" size={18} color={theme.primary} />
                      </TouchableOpacity>
                    ) : null}
                    {doc.localUri || doc.driveFileId ? (
                      <TouchableOpacity
                        onPress={() =>
                          openOrDownloadDriveFile({
                            id: doc.id,
                            localUri: doc.localUri,
                            driveFileId: doc.driveFileId,
                            fileName: doc.title,
                            onDownloaded: (uri) => updateVaultDoc(doc.id, { localUri: uri }),
                          })
                        }
                      >
                        <Ionicons name={doc.localUri ? 'share-outline' : 'cloud-download-outline'} size={18} color={theme.accent} />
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
              <PrimaryButton theme={theme} label="PDF / File" icon="document-attach-outline" variant="secondary" onPress={() => pickDocument('note')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Photo" icon="image-outline" variant="secondary" onPress={() => pickPhoto('note')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Scan" icon="camera-outline" variant="secondary" onPress={() => scanWithCamera('note')} style={{ flex: 1 }} />
            </View>
            {nAtts.map((a) => (
              <Text key={a.id} style={{ fontSize: 12, color: theme.primary, marginBottom: 4 }}>
                📎 {a.name} ({formatBytes(a.size)}) {canUploadToDrive ? '• auto-uploads to Drive' : ''}
              </Text>
            ))}
            <PrimaryButton
              theme={theme}
              label={transferBusy === 'saving_note' ? 'Uploading to Drive...' : 'Save Note'}
              icon="checkmark-circle"
              disabled={transferBusy === 'saving_note'}
              onPress={saveNote}
              style={{ marginTop: 8 }}
            />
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
              <PrimaryButton theme={theme} label="File" icon="document-attach-outline" variant="secondary" onPress={() => pickDocument('vault')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Photo" icon="image-outline" variant="secondary" onPress={() => pickPhoto('vault')} style={{ flex: 1 }} />
              <PrimaryButton theme={theme} label="Scan" icon="camera-outline" variant="secondary" onPress={() => scanWithCamera('vault')} style={{ flex: 1 }} />
            </View>
            {dUri ? (
              <Text style={{ fontSize: 11.5, color: theme.success, marginBottom: 8 }}>
                ✓ File ready {canUploadToDrive ? '• will upload to ScholarDrive/Vault_Encrypted/' : '• saved locally'}
              </Text>
            ) : null}
            <PrimaryButton theme={theme} label="Encrypt & Save to Vault" icon="shield-checkmark" onPress={saveVaultDoc} />
          </ScrollView>
          </KeyboardSafe>
        </SafeAreaView>
      </Modal>

      {/* Feature #5: Cross-Device Vault Recovery Key Modal */}
      <Modal visible={keyModalOpen} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setKeyModalOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }}>
          <KeyboardSafe>
          <View style={styles.modalHead}>
            <Text style={[styles.title, { color: theme.text }]}>Cross-Device Vault Key</Text>
            <TouchableOpacity onPress={() => setKeyModalOpen(false)}>
              <Text style={{ color: theme.primary, fontWeight: '700', fontSize: 15 }}>Close</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <Text style={{ fontSize: 12.5, color: theme.textSecondary, lineHeight: 18, marginBottom: 12 }}>
              Your Aadhaar, PAN &amp; secrets are encrypted with a 256-bit AES key stored only inside this device&apos;s Keychain. Copy this key once to your iPad so synced Drive vault items decrypt on BOTH devices!
            </Text>
            <PrimaryButton
              theme={theme}
              label="Copy This Device's Recovery Key"
              icon="copy-outline"
              onPress={async () => {
                try {
                  const key = await exportVaultRecoveryKey();
                  await Clipboard.setStringAsync(key);
                  showToast('256-bit Vault key copied! Keep it strictly private.');
                } catch (err) {
                  Alert.alert(
                    'Keychain Error',
                    err instanceof Error ? err.message : 'Could not read Vault recovery key.'
                  );
                }
              }}
              style={{ marginBottom: 16 }}
            />
            <LabeledInput
              theme={theme}
              label="Or Import Key from Your Other Device"
              value={importKeyText}
              onChangeText={setImportKeyText}
              autoCapitalize="none"
              placeholder="Paste 64-character hex key..."
            />
            <PrimaryButton
              theme={theme}
              label="Import Key into Keychain"
              icon="key-outline"
              variant="secondary"
              onPress={async () => {
                try {
                  const res = await importVaultRecoveryKey(importKeyText);
                  if (res.ok) {
                    setImportKeyText('');
                    setRevealed({});
                    setKeyModalOpen(false);
                    showToast('Recovery key imported! Drive vault docs will now decrypt.');
                  } else {
                    Alert.alert('Invalid Key', res.error || 'Could not import key.');
                  }
                } catch (err) {
                  Alert.alert('Import Failed', err instanceof Error ? err.message : 'Could not import key.');
                }
              }}
            />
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

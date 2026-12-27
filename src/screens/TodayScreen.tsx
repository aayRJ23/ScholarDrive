import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { FadeSlideIn, PressableScale, PulseDot } from '../components/Motion';
import { Badge, Card, EmptyState, SectionTitle } from '../components/UI';
import { useAppStore } from '../store/useAppStore';
import { AppTheme, useLayout } from '../theme/theme';
import { computeAttendanceStats } from '../utils/attendance';
import {
  DAY_FULL,
  daysBetween,
  formatPrettyDate,
  formatTime12h,
  getDayOfWeek,
  greetingForNow,
  nowMinutes,
  timeToMinutes,
  toDateKey,
} from '../utils/date';

export function TodayScreen({
  theme,
  onOpenSearch,
  onOpenCapture,
}: {
  theme: AppTheme;
  onOpenSearch: () => void;
  onOpenCapture: () => void;
}) {
  const { isTablet } = useLayout();
  const data = useAppStore((s) => s.data);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const markAttendance = useAppStore((s) => s.markAttendance);
  const toggleHomework = useAppStore((s) => s.toggleHomework);
  const toggleReminderCompletedDate = useAppStore((s) => s.toggleReminderCompletedDate);
  const showToast = useAppStore((s) => s.showToast);

  const todayKey = toDateKey();
  const dayOfWeek = getDayOfWeek(todayKey);
  const curMin = nowMinutes();

  const todayClasses = useMemo(() => {
    const items: {
      subjectId: string;
      code: string;
      name: string;
      color: string;
      slotId: string;
      startTime: string;
      endTime: string;
      room?: string;
      kind: string;
      isNow: boolean;
      isPast: boolean;
    }[] = [];
    for (const sub of data.subjects) {
      for (const slot of sub.schedule) {
        if (slot.day === dayOfWeek) {
          const st = timeToMinutes(slot.startTime);
          const et = timeToMinutes(slot.endTime);
          items.push({
            subjectId: sub.id,
            code: sub.code,
            name: sub.name,
            color: sub.color,
            slotId: slot.id,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room || sub.room,
            kind: slot.kind,
            isNow: curMin >= st && curMin <= et,
            isPast: curMin > et,
          });
        }
      }
    }
    return items.sort((a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
  }, [data.subjects, dayOfWeek, curMin]);

  const todayHoliday = data.calendarEvents.find(
    (e) => e.type === 'holiday' && e.date <= todayKey && (e.endDate || e.date) >= todayKey
  );

  const todayRoutines = useMemo(() => {
    const isWeekday = dayOfWeek >= 1 && dayOfWeek <= 5;
    return data.reminders
      .filter((r) => {
        if (!r.enabled) return false;
        if (r.repeat === 'daily') return true;
        if (r.repeat === 'weekdays') return isWeekday;
        if (r.repeat === 'weekly') return r.weekday === dayOfWeek;
        return r.date === todayKey;
      })
      .sort((a, b) => timeToMinutes(a.time) - timeToMinutes(b.time));
  }, [data.reminders, dayOfWeek, todayKey]);

  const urgentHomework = useMemo(() => {
    return data.homework
      .filter((h) => !h.completed)
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
      .slice(0, 6);
  }, [data.homework]);

  const upcomingExams = useMemo(() => {
    return data.calendarEvents
      .filter((e) => (e.type === 'exam' || e.type === 'quiz' || e.type === 'deadline') && e.date >= todayKey)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(0, 3);
  }, [data.calendarEvents, todayKey]);

  const attendanceAlerts = useMemo(() => {
    return data.subjects
      .filter((s) => s.targetAttendance > 0 && s.credits > 0)
      .map((s) => ({
        subject: s,
        stats: computeAttendanceStats(data.attendance, s.id, s.targetAttendance),
      }))
      .filter((x) => x.stats.status === 'danger' || x.stats.status === 'borderline');
  }, [data.subjects, data.attendance]);

  const todayFocusMins = useMemo(() => {
    return Math.round(
      data.timerSessions
        .filter((s) => s.completedAt.startsWith(todayKey) && s.mode !== 'break')
        .reduce((acc, s) => acc + s.durationSec, 0) / 60
    );
  }, [data.timerSessions, todayKey]);

  // Smart mentor guidance message
  const mentorMessage = useMemo(() => {
    if (todayHoliday) {
      return `Holiday today (${todayHoliday.title})! Great chance to clear pending HW or revise tough topics calmly.`;
    }
    const overdue = data.homework.filter((h) => !h.completed && h.dueDate < todayKey).length;
    if (overdue > 0) {
      return `You have ${overdue} overdue task${overdue > 1 ? 's' : ''}. Knock out the smallest one in a 25-min Focus block first!`;
    }
    if (attendanceAlerts.length > 0) {
      const a = attendanceAlerts[0];
      return `Attendance watch: ${a.subject.code} is at ${a.stats.percentage.toFixed(0)}%. ${a.stats.message}`;
    }
    const nextClass = todayClasses.find((c) => !c.isPast);
    if (nextClass) {
      return nextClass.isNow
        ? `You're in ${nextClass.code} right now (${nextClass.room || 'class'}). Tap + to auto-tag a note or HW!`
        : `Next up: ${nextClass.code} at ${formatTime12h(nextClass.startTime)}. Review last notes for 5 mins before entering!`;
    }
    if (upcomingExams.length > 0) {
      const diff = daysBetween(todayKey, upcomingExams[0].date);
      return `${upcomingExams[0].title} is in ${diff} day${diff === 1 ? '' : 's'}. Small daily revision beats late cramming!`;
    }
    return `Clean slate! Plan your top 2 priorities or start a focused study session.`;
  }, [todayHoliday, data.homework, todayKey, attendanceAlerts, todayClasses, upcomingExams]);

  const getAttStatus = (subjectId: string, slotId: string) =>
    data.attendance.find((a) => a.subjectId === subjectId && a.date === todayKey && a.slotId === slotId)?.status;

  return (
    <ScrollView contentContainerStyle={[styles.scroll, isTablet && { paddingHorizontal: 22 }]}>
      {/* Top Greeting Header */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.greet, { color: theme.textMuted }]}>
            {greetingForNow()} • {DAY_FULL[dayOfWeek]}
          </Text>
          <Text style={[styles.name, { color: theme.text }]}>
            {data.settings.userName || 'Scholar'}
          </Text>
          <Text style={[styles.inst, { color: theme.primary }]}>
            {data.settings.institutionLabel}
          </Text>
        </View>
        <View style={styles.iconActions}>
          <TouchableOpacity
            onPress={onOpenSearch}
            style={[styles.circleBtn, { backgroundColor: theme.surface, borderColor: theme.border }]}
          >
            <Ionicons name="search" size={19} color={theme.text} />
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onOpenCapture}
            style={[styles.circleBtn, { backgroundColor: theme.primary, borderColor: theme.primary }]}
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Mentor Card */}
      {data.settings.mentorEnabled ? (
        <FadeSlideIn delayMs={40}>
          <View style={[styles.mentor, { backgroundColor: theme.navy }]}>
            <View style={styles.mentorHead}>
              <PulseDot color="#38BDF8" size={7} />
              <Text style={styles.mentorLabel}>DAILY MENTOR GUIDE</Text>
            </View>
            <Text style={styles.mentorText}>{mentorMessage}</Text>
          </View>
        </FadeSlideIn>
      ) : null}

      {/* KPI Quick Strip */}
      <FadeSlideIn delayMs={80}>
        <View style={styles.kpiRow}>
          <Card theme={theme} style={styles.kpi} onPress={() => setActiveTab('subjects')}>
            <Text style={[styles.kpiVal, { color: theme.primary }]} adjustsFontSizeToFit numberOfLines={1}>{todayClasses.length}</Text>
            <Text style={[styles.kpiLbl, { color: theme.textMuted }]} numberOfLines={1}>Classes</Text>
          </Card>
          <Card theme={theme} style={styles.kpi} onPress={onOpenCapture}>
            <Text style={[styles.kpiVal, { color: theme.warning }]} adjustsFontSizeToFit numberOfLines={1}>
              {data.homework.filter((h) => !h.completed).length}
            </Text>
            <Text style={[styles.kpiLbl, { color: theme.textMuted }]} numberOfLines={1}>Pending</Text>
          </Card>
          <Card theme={theme} style={styles.kpi} onPress={() => setActiveTab('focus')}>
            <Text style={[styles.kpiVal, { color: theme.accent }]} adjustsFontSizeToFit numberOfLines={1}>{todayFocusMins}m</Text>
            <Text style={[styles.kpiLbl, { color: theme.textMuted }]} numberOfLines={1}>Focused</Text>
          </Card>
          <Card theme={theme} style={styles.kpi} onPress={() => setActiveTab('vault')}>
            <Text style={[styles.kpiVal, { color: theme.success }]} adjustsFontSizeToFit numberOfLines={1}>{data.notes.length}</Text>
            <Text style={[styles.kpiLbl, { color: theme.textMuted }]} numberOfLines={1}>Notes</Text>
          </Card>
        </View>
      </FadeSlideIn>

      {todayHoliday ? (
        <Card theme={theme} style={{ backgroundColor: theme.successSoft, borderColor: theme.success, marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="sunny-outline" size={20} color={theme.success} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: theme.success, fontSize: 13 }}>
                Holiday: {todayHoliday.title}
              </Text>
              <Text style={{ fontSize: 11.5, color: theme.textSecondary }}>
                {todayHoliday.description || 'Regular classes may be off today.'}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <View style={isTablet ? styles.twoColTablet : undefined}>
        <View style={isTablet ? { flex: 1 } : undefined}>
          {/* Today's Classes & Duties */}
          <SectionTitle
            theme={theme}
            title="Today's Schedule"
            rightLabel="Timetable →"
            onRightPress={() => setActiveTab('subjects')}
          />
          {todayClasses.length === 0 ? (
            <EmptyState
              theme={theme}
              icon="cafe-outline"
              title="No classes scheduled today"
              subtitle="Use Subjects tab to customize your weekly timetable & TA duty slots."
              actionLabel="Edit Subjects"
              onAction={() => setActiveTab('subjects')}
            />
          ) : (
            todayClasses.map((c) => {
              const att = getAttStatus(c.subjectId, c.slotId);
              return (
                <Card
                  key={`${c.subjectId}_${c.slotId}`}
                  theme={theme}
                  style={[
                    styles.classCard,
                    { borderLeftColor: c.color, borderLeftWidth: 4 },
                    c.isNow && { borderColor: c.color, backgroundColor: theme.surfaceElevated },
                  ]}
                >
                  <View style={styles.classTop}>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 }}>
                        <Text style={[styles.classCode, { color: c.color }]}>{c.code}</Text>
                        {c.isNow ? (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: c.color, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 }}>
                            <PulseDot color="#FFFFFF" size={6} />
                            <Text style={{ color: '#FFFFFF', fontSize: 9.5, fontWeight: '800' }}>LIVE</Text>
                          </View>
                        ) : null}
                        <Badge
                          label={c.kind.replace('_', ' ').toUpperCase()}
                          bg={theme.surfaceAlt}
                          fg={theme.textMuted}
                        />
                      </View>
                      <Text style={[styles.className, { color: theme.text }]} numberOfLines={1}>{c.name}</Text>
                      <Text style={[styles.classMeta, { color: theme.textMuted }]} numberOfLines={1}>
                        {formatTime12h(c.startTime)} – {formatTime12h(c.endTime)}
                        {c.room ? ` • ${c.room}` : ''}
                      </Text>
                    </View>
                    <View style={styles.attBtns}>
                      <PressableScale
                        scaleTo={0.86}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          markAttendance(c.subjectId, todayKey, 'present', c.slotId);
                          showToast(`${c.code}: Marked Present`);
                        }}
                        style={[
                          styles.attPill,
                          { backgroundColor: att === 'present' ? theme.success : theme.surfaceAlt },
                        ]}
                      >
                        <Text style={[styles.attTxt, { color: att === 'present' ? '#FFF' : theme.textSecondary }]}>
                          P
                        </Text>
                      </PressableScale>
                      <PressableScale
                        scaleTo={0.86}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          markAttendance(c.subjectId, todayKey, 'absent', c.slotId);
                          showToast(`${c.code}: Marked Absent`);
                        }}
                        style={[
                          styles.attPill,
                          { backgroundColor: att === 'absent' ? theme.danger : theme.surfaceAlt },
                        ]}
                      >
                        <Text style={[styles.attTxt, { color: att === 'absent' ? '#FFF' : theme.textSecondary }]}>
                          A
                        </Text>
                      </PressableScale>
                      <PressableScale
                        scaleTo={0.86}
                        onPress={() => {
                          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                          markAttendance(c.subjectId, todayKey, 'cancelled', c.slotId);
                          showToast(`${c.code}: Marked Cancelled`);
                        }}
                        style={[
                          styles.attPill,
                          { backgroundColor: att === 'cancelled' ? theme.warning : theme.surfaceAlt },
                        ]}
                      >
                        <Text style={[styles.attTxt, { color: att === 'cancelled' ? '#FFF' : theme.textSecondary }]}>
                          C
                        </Text>
                      </PressableScale>
                    </View>
                  </View>
                </Card>
              );
            })
          )}

          {/* Daily Routines & TA Biometric Check-ins */}
          <SectionTitle
            theme={theme}
            title="Daily Reminders & Biometric"
            rightLabel="Manage →"
            onRightPress={() => setActiveTab('focus')}
          />
          {todayRoutines.length === 0 ? (
            <Card theme={theme}>
              <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                No reminders active today. Add TA biometric, exam, or routine reminders in Timer/Reminders!
              </Text>
            </Card>
          ) : (
            todayRoutines.map((r) => {
              const done = (r.completedDates || []).includes(todayKey);
              return (
                <Card
                  key={r.id}
                  theme={theme}
                  style={styles.remRow}
                  onPress={() => toggleReminderCompletedDate(r.id, todayKey)}
                >
                  <Ionicons
                    name={done ? 'checkmark-circle' : 'ellipse-outline'}
                    size={22}
                    color={done ? theme.success : r.category === 'biometric' ? theme.warning : theme.primary}
                  />
                  <View style={{ flex: 1 }}>
                    <Text
                      style={[
                        styles.remTitle,
                        { color: done ? theme.textMuted : theme.text, textDecorationLine: done ? 'line-through' : 'none' },
                      ]}
                    >
                      {r.title}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                      {formatTime12h(r.time)} • {r.category.replace('_', ' ')}
                    </Text>
                  </View>
                  {r.category === 'biometric' && !done ? (
                    <Badge label="URGENT" bg={theme.warningSoft} fg={theme.warning} />
                  ) : null}
                </Card>
              );
            })
          )}
        </View>

        <View style={isTablet ? { flex: 1 } : undefined}>
          {/* Homework & Tasks */}
          <SectionTitle
            theme={theme}
            title="Homework & Daily Tasks"
            rightLabel="+ Add"
            onRightPress={onOpenCapture}
          />
          {urgentHomework.length === 0 ? (
            <EmptyState
              theme={theme}
              icon="checkmark-done-circle-outline"
              title="All homework cleared!"
              subtitle="Tap + Add whenever a professor assigns new homework or reading."
              actionLabel="Add Task"
              onAction={onOpenCapture}
            />
          ) : (
            urgentHomework.map((hw) => {
              const sub = data.subjects.find((s) => s.id === hw.subjectId);
              const isOverdue = hw.dueDate < todayKey;
              return (
                <Card key={hw.id} theme={theme} style={styles.remRow} onPress={() => toggleHomework(hw.id)}>
                  <Ionicons name="square-outline" size={21} color={isOverdue ? theme.danger : theme.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.remTitle, { color: theme.text }]}>{hw.title}</Text>
                    <Text style={{ fontSize: 11.5, color: isOverdue ? theme.danger : theme.textMuted }}>
                      {sub ? `${sub.code} • ` : ''}
                      {isOverdue ? 'OVERDUE • ' : ''}
                      Due {formatPrettyDate(hw.dueDate)}
                      {hw.dueTime ? ` at ${formatTime12h(hw.dueTime)}` : ''}
                    </Text>
                  </View>
                  <Badge
                    label={hw.priority.toUpperCase()}
                    bg={hw.priority === 'urgent' ? theme.dangerSoft : hw.priority === 'high' ? theme.warningSoft : theme.surfaceAlt}
                    fg={hw.priority === 'urgent' ? theme.danger : hw.priority === 'high' ? theme.warning : theme.textSecondary}
                  />
                </Card>
              );
            })
          )}

          {/* Upcoming Exams / Quizzes / Deadlines */}
          <SectionTitle
            theme={theme}
            title="Upcoming Exams & Milestones"
            rightLabel="Calendar →"
            onRightPress={() => setActiveTab('calendar')}
          />
          {upcomingExams.length === 0 ? (
            <Card theme={theme}>
              <Text style={{ color: theme.textMuted, fontSize: 13 }}>
                No upcoming exams/deadlines added yet. Feed them anytime in Calendar or via JSON import!
              </Text>
            </Card>
          ) : (
            upcomingExams.map((e) => {
              const diff = daysBetween(todayKey, e.date);
              return (
                <Card key={e.id} theme={theme} style={styles.remRow} onPress={() => setActiveTab('calendar')}>
                  <View style={[styles.countdownBox, { backgroundColor: e.type === 'exam' ? theme.dangerSoft : theme.primarySoft }]}>
                    <Text style={{ fontSize: 14, fontWeight: '900', color: e.type === 'exam' ? theme.danger : theme.primary }}>
                      {diff === 0 ? '!' : `${diff}d`}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.remTitle, { color: theme.text }]}>{e.title}</Text>
                    <Text style={{ fontSize: 11.5, color: theme.textMuted }}>
                      {formatPrettyDate(e.date)}
                      {e.startTime ? ` • ${formatTime12h(e.startTime)}` : ''}
                      {e.location ? ` • ${e.location}` : ''}
                    </Text>
                  </View>
                  <Badge label={e.type.toUpperCase()} bg={theme.surfaceAlt} fg={theme.textSecondary} />
                </Card>
              );
            })
          )}

          {/* Attendance Watch */}
          {attendanceAlerts.length > 0 ? (
            <>
              <SectionTitle theme={theme} title="Attendance Alerts" />
              {attendanceAlerts.map(({ subject, stats }) => (
                <Card
                  key={subject.id}
                  theme={theme}
                  style={{
                    marginBottom: 8,
                    borderLeftWidth: 4,
                    borderLeftColor: stats.status === 'danger' ? theme.danger : theme.warning,
                  }}
                >
                  <Text style={{ fontWeight: '800', color: theme.text, fontSize: 13.5 }}>
                    {subject.code} — {stats.percentage.toFixed(1)}%
                  </Text>
                  <Text style={{ fontSize: 12, color: stats.status === 'danger' ? theme.danger : theme.warning, marginTop: 2 }}>
                    {stats.message}
                  </Text>
                </Card>
              ))}
            </>
          ) : null}
        </View>
      </View>

      <View style={{ height: 26 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingHorizontal: 14, paddingTop: 4, paddingBottom: 30 },
  topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  greet: { fontSize: 12, fontWeight: '600' },
  name: { fontSize: 24, fontWeight: '900', letterSpacing: -0.5 },
  inst: { fontSize: 12, fontWeight: '700', marginTop: 1 },
  iconActions: { flexDirection: 'row', gap: 8 },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mentor: { borderRadius: 16, padding: 14, marginBottom: 12 },
  mentorHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  mentorLabel: { color: '#7DD3FC', fontSize: 10.5, fontWeight: '800', letterSpacing: 0.7 },
  mentorText: { color: '#F1F5F9', fontSize: 13.2, lineHeight: 19, fontWeight: '500' },
  kpiRow: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  kpi: { flex: 1, padding: 10, alignItems: 'center', borderRadius: 13 },
  kpiVal: { fontSize: 18, fontWeight: '900' },
  kpiLbl: { fontSize: 10, fontWeight: '600', marginTop: 2, textAlign: 'center' },
  twoColTablet: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  classCard: { marginBottom: 8, paddingVertical: 11 },
  classTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  classCode: { fontSize: 12, fontWeight: '900' },
  className: { fontSize: 14.5, fontWeight: '700', marginTop: 2 },
  classMeta: { fontSize: 11.5, marginTop: 2 },
  attBtns: { flexDirection: 'row', gap: 5 },
  attPill: { width: 29, height: 29, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  attTxt: { fontSize: 12, fontWeight: '800' },
  remRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8, paddingVertical: 11 },
  remTitle: { fontSize: 13.5, fontWeight: '700' },
  countdownBox: { width: 42, height: 42, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
});

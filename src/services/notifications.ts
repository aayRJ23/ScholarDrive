import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { Reminder } from '../types/models';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function initNotifications(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('scholardrive-alerts', {
        name: 'ScholarDrive Alerts',
        importance: Notifications.AndroidImportance.HIGH,
        sound: 'default',
        vibrationPattern: [0, 250, 250, 250],
      });
    }
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status === 'granted') return true;
    const req = await Notifications.requestPermissionsAsync();
    return req.status === 'granted';
  } catch {
    return false;
  }
}

export async function cancelNotification(notificationId?: string): Promise<void> {
  if (!notificationId) return;
  try {
    await Notifications.cancelScheduledNotificationAsync(notificationId);
  } catch {
    // ignore if already fired/missing
  }
}

export async function cancelNotifications(notificationIds?: string[], legacyId?: string): Promise<void> {
  const allIds = Array.from(new Set([...(notificationIds || []), ...(legacyId ? [legacyId] : [])]));
  await Promise.all(allIds.map((id) => cancelNotification(id)));
}

export async function cancelAllScheduledNotifications(): Promise<void> {
  try {
    await Notifications.cancelAllScheduledNotificationsAsync();
  } catch {
    // ignore errors when clearing notifications on logout/wipe
  }
}

export async function scheduleReminderNotifications(reminder: Reminder): Promise<string[]> {
  if (!reminder.enabled) return [];
  try {
    const [hourStr, minStr] = reminder.time.split(':');
    const hour = parseInt(hourStr, 10);
    const minute = parseInt(minStr, 10);
    if (isNaN(hour) || isNaN(minute)) return [];

    const content: Notifications.NotificationContentInput = {
      title: reminder.title,
      body: reminder.note || `Scheduled ${reminder.category.replace('_', ' ')} reminder`,
      sound: true,
      priority: Notifications.AndroidNotificationPriority.HIGH,
      data: { reminderId: reminder.id },
    };

    if (reminder.repeat === 'daily') {
      const id = await Notifications.scheduleNotificationAsync({
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DAILY,
          hour,
          minute,
        },
      });
      return [id];
    }

    if (reminder.repeat === 'weekdays') {
      // expo-notifications uses 1=Sunday, 2=Monday ... 6=Friday, 7=Saturday
      const weekdays = [2, 3, 4, 5, 6];
      const ids: string[] = [];
      for (const wd of weekdays) {
        const id = await Notifications.scheduleNotificationAsync({
          content,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: wd,
            hour,
            minute,
          },
        });
        ids.push(id);
      }
      return ids;
    }

    if (reminder.repeat === 'weekly' && reminder.weekday !== undefined) {
      // expo-notifications uses 1=Sunday ... 7=Saturday
      const id = await Notifications.scheduleNotificationAsync({
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
          weekday: reminder.weekday + 1,
          hour,
          minute,
        },
      });
      return [id];
    }

    if (reminder.date) {
      const [y, m, d] = reminder.date.split('-').map(Number);
      const fireDate = new Date(y, m - 1, d, hour, minute, 0);
      if (fireDate.getTime() <= Date.now()) return [];
      const id = await Notifications.scheduleNotificationAsync({
        content,
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: fireDate,
        },
      });
      return [id];
    }
    return [];
  } catch {
    return [];
  }
}

export async function scheduleReminderNotification(reminder: Reminder): Promise<string | undefined> {
  const ids = await scheduleReminderNotifications(reminder);
  return ids[0];
}

export async function scheduleTimerNotification(
  title: string,
  body: string,
  secondsFromNow: number
): Promise<string | undefined> {
  if (secondsFromNow <= 0) return undefined;
  try {
    return await Notifications.scheduleNotificationAsync({
      content: {
        title,
        body,
        sound: true,
        priority: Notifications.AndroidNotificationPriority.HIGH,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(secondsFromNow)),
        repeats: false,
      },
    });
  } catch {
    return undefined;
  }
}

export async function sendInstantTestNotification(): Promise<boolean> {
  const granted = await initNotifications();
  if (!granted) return false;
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'ScholarDrive Notification Working!',
        body: 'Exam, TA biometric & timer alerts are ready on this device.',
        sound: true,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: 2,
        repeats: false,
      },
    });
    return true;
  } catch {
    return false;
  }
}

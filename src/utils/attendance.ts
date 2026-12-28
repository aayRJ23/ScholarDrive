import { AttendanceRecord } from '../types/models';

export interface AttendanceStats {
  present: number;
  absent: number;
  cancelled: number;
  totalHeld: number;
  percentage: number; // 0..100
  status: 'safe' | 'borderline' | 'danger' | 'none';
  canSkip: number; // max future classes skippable while staying >= target
  mustAttend: number; // consecutive future classes needed to reach >= target
  message: string;
}

export function computeAttendanceStats(
  records: AttendanceRecord[],
  subjectId: string,
  targetPct = 75
): AttendanceStats {
  const target = Math.max(1, Math.min(100, targetPct)) / 100;
  const sub = records.filter((r) => r.subjectId === subjectId);
  let present = 0;
  let absent = 0;
  let cancelled = 0;

  for (const r of sub) {
    if (r.status === 'present') present++;
    else if (r.status === 'absent') absent++;
    else cancelled++;
  }

  const totalHeld = present + absent;
  if (totalHeld === 0) {
    return {
      present,
      absent,
      cancelled,
      totalHeld: 0,
      percentage: 100,
      status: 'none',
      canSkip: 0,
      mustAttend: 0,
      message: 'No classes logged yet',
    };
  }

  const percentage = (present / totalHeld) * 100;

  // How many classes can be skipped safely: present / (total + x) >= target => x <= present/target - total
  const canSkip = Math.max(0, Math.floor(present / target - totalHeld));

  // How many consecutive classes needed: (present + y) / (total + y) >= target => y >= (target*total - present)/(1 - target)
  let mustAttend = 0;
  if (percentage < targetPct) {
    if (target >= 1) {
      mustAttend = 999;
    } else {
      mustAttend = Math.max(1, Math.ceil((target * totalHeld - present) / (1 - target)));
    }
  }

  let status: AttendanceStats['status'] = 'safe';
  let message = '';

  if (percentage < targetPct) {
    status = 'danger';
    message = `Attend next ${mustAttend} class${mustAttend === 1 ? '' : 'es'} to reach ${targetPct}%`;
  } else if (percentage < targetPct + 5) {
    status = 'borderline';
    message =
      canSkip > 0
        ? `Close to ${targetPct}% — can skip ${canSkip} class${canSkip === 1 ? '' : 'es'}`
        : `Close to ${targetPct}% target — keep attending regularly`;
  } else {
    status = 'safe';
    message =
      canSkip > 0
        ? `Safe — can skip up to ${canSkip} class${canSkip === 1 ? '' : 'es'} & stay ≥ ${targetPct}%`
        : `On track — meeting your ${targetPct}% target`;
  }

  return {
    present,
    absent,
    cancelled,
    totalHeld,
    percentage,
    status,
    canSkip,
    mustAttend,
    message,
  };
}

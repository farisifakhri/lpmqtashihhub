import React from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { useNow } from '@/components/ui/SlaIndicator';
import { MINUTES_PER_WORKDAY, makeCalendar, slaPercent, workMinutesBetween } from '@/lib/work-minutes';

/**
 * Badge SLA dari menit kerja terpakai sejak startAt: "Tepat Waktu 100%" selama dalam target,
 * lewat target "Terlambat X%" yang terus turun mengikuti jam kerja (target ÷ terpakai).
 * Warna kuning bila sisa ≤ 1 HK, merah bila lewat target.
 */
export function SlaPercentBadge({ startAt, endAt = null, targetMinutes, holidays, workdays, className, ...props }) {
  const running = Boolean(startAt) && !endAt;
  const now = useNow(running);
  if (!startAt || !targetMinutes) return null;
  const used = workMinutesBetween(startAt, endAt || now, makeCalendar(holidays, workdays));
  const { late, label } = slaPercent(used, targetMinutes);
  const nearDue = !late && !endAt && targetMinutes - used <= MINUTES_PER_WORKDAY;
  const variant = late ? 'danger' : nearDue ? 'warning' : 'success';
  const icon = late ? AlertTriangle : nearDue ? Clock : CheckCircle2;
  return <Badge variant={variant} icon={icon} className={className} {...props}>{label}</Badge>;
}

export default SlaPercentBadge;

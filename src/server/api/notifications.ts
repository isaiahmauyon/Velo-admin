import 'server-only';
import { adminFetch } from './client';
import { toEvent, type EventView } from './mappers';
import { obj, pickNum, pickBool, list } from './raw';

export type NotificationAudience = 'ALL' | 'ATTENDEES' | 'ORGANIZERS' | 'EVENT_GUESTS' | 'USERS';

export type NotificationPreview = {
  recipients: number;
  withDevices: number;
};

export type NotificationSendResult = {
  recipients: number;
  push: boolean;
};

export async function fetchNotificationEventOptions(): Promise<[string, string][]> {
  const raw = await adminFetch<unknown>('/admin/v1/events', { query: { page: 1, pageSize: 100 } });
  return list(obj(raw).items)
    .map(toEvent)
    .filter((event): event is EventView => event !== null)
    .sort((a, b) => (b.startsAt ?? '').localeCompare(a.startsAt ?? '') || a.title.localeCompare(b.title))
    .map((event) => [event.id, event.title] as [string, string]);
}

export async function previewNotification(body: {
  audience: NotificationAudience;
  eventId?: string;
  userIds?: string[];
}): Promise<NotificationPreview> {
  const raw = await adminFetch<unknown>('/admin/v1/notifications/preview', { method: 'POST', body });
  const r = obj(raw);
  return {
    recipients: pickNum(r, 'recipients') ?? 0,
    withDevices: pickNum(r, 'withDevices') ?? 0,
  };
}

export async function sendNotification(body: {
  audience: NotificationAudience;
  eventId?: string;
  userIds?: string[];
  title: string;
  message: string;
  actionUrl?: string;
  push: boolean;
  reason: string;
}): Promise<NotificationSendResult> {
  const raw = await adminFetch<unknown>('/admin/v1/notifications', { method: 'POST', body });
  const r = obj(raw);
  return {
    recipients: pickNum(r, 'recipients') ?? 0,
    push: pickBool(r, 'push') ?? body.push,
  };
}

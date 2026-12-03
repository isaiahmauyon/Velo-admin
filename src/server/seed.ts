import 'server-only';
import type { Admin, AuditEntry, ContentItem, Database, Dispute, EmailLog, Note, PromoCode, SuppressedAddress, Event, EventStatus, Host, KycStatus, Order, PaymentAttempt, Payout, PrivacyRequest, Report, Ticket, User, WebhookLog } from './types';

// Demo data so the console works before the backend's /admin endpoints exist.
// Deterministic (seeded PRNG) so every restart shows the same platform; dates are relative to boot.

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const DAY = 86_400_000;

/** Paystack local-card fee passed to the buyer: 1.5% + ₦100 (waived under ₦2,500), capped at ₦2,000. Same rule as the Velo app. */
function serviceFee(subtotal: number) {
  if (subtotal <= 0) return 0;
  let gross = Math.ceil(subtotal / 0.985);
  if (gross >= 2500) gross = Math.ceil((subtotal + 100) / 0.985);
  return Math.min(2000, gross - subtotal);
}

const first = ['Tolu', 'Ada', 'Seyi', 'Chidi', 'Amaka', 'Bola', 'Kemi', 'Ifeanyi', 'Zainab', 'Tunde', 'Ngozi', 'Femi', 'Halima', 'Emeka', 'Funke', 'Yemi', 'Uche', 'Aisha', 'Dayo', 'Chioma', 'Kunle', 'Nneka', 'Sola', 'Ibrahim', 'Temi', 'Obinna', 'Lola', 'Musa', 'Ebuka', 'Bisi'];
const last = ['Bakare', 'Okafor', 'Adeyemi', 'Nwosu', 'Eze', 'Balogun', 'Okoro', 'Lawal', 'Bello', 'Ogunleye', 'Afolabi', 'Danjuma', 'Obi', 'Adebayo', 'Ibe', 'Usman', 'Oyelaran', 'Chukwu', 'Abubakar', 'Olatunji'];
const cities = ['Lagos', 'Lagos', 'Lagos', 'Abuja', 'Port Harcourt', 'Ibadan', 'Enugu'];
const venues: Record<string, string[]> = {
  Lagos: ['Landmark Beach, VI', 'Muri Okunola Park', 'Yaba Tech Hub', 'Terra Kulture', 'The Garden, Ikoyi', 'Eko Hotel'],
  Abuja: ['Transcorp Hilton', 'Jabi Lake Mall', 'Civic Centre'],
  'Port Harcourt': ['Hotel Presidential', 'Atrium Garden'],
  Ibadan: ['Cocoa House', 'The Polo Club'],
  Enugu: ['Nike Lake Resort', 'Polo Park'],
};
const hostNames = ['Rooftop Sessions', 'Lagos Design Mixer', 'Jollof & Jazz Co.', 'Build Lagos', 'Afrobeats Live NG', 'Founders Breakfast Club', 'Yaba Creatives', 'Sunday Supper Club', 'Comedy Central Lagos', 'Abuja Tech Week', 'Run Lagos', 'Art After Dark'];
const eventSeeds: [string, string, number][] = [
  ['Afrobeats on the Roof', 'Music', 5000],
  ['Lagos Design Mixer', 'Design', 0],
  ['Jollof & Jazz Brunch', 'Food & Drink', 12000],
  ['Build Lagos Product Summit', 'Technology', 25000],
  ['Amapiano Sundown', 'Music', 8000],
  ['Founders Breakfast: Fundraising', 'Business', 15000],
  ['Figma to Code Workshop', 'Workshop', 10000],
  ['Sunday Supper Club', 'Food & Drink', 30000],
  ['Stand-up Night Vol. 7', 'Comedy', 6000],
  ['Abuja Tech Week Opening', 'Technology', 0],
  ['Run Lagos 10K', 'Sports', 7500],
  ['Art After Dark', 'Art', 4000],
  ['Highlife Revival', 'Music', 6500],
  ['Product Managers Meetup', 'Technology', 0],
  ['Wine & Paint Evening', 'Art', 18000],
  ['Gidi Fashion Pop-up', 'Fashion', 3000],
  ['Creative Systems Meetup', 'Community', 0],
  ['Street Food Festival', 'Food & Drink', 2500],
  ['Detty December Kickoff', 'Music', 20000],
  ['Women in Tech Brunch', 'Technology', 9000],
  ['Poetry & Palm Wine', 'Art', 3500],
  ['Lekki Sunset Yoga', 'Wellness', 4500],
  ['Comedy Roast Night', 'Comedy', 10000],
  ['Owambe Masterclass', 'Community', 5000],
  ['FREE iPhone Giveaway Party', 'Music', 15000],
  ['Crypto Millionaire Bootcamp', 'Business', 50000],
];

export function seed(): Database {
  const r = rng(20261203);
  const now = Date.now();
  const pick = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)]!;
  const between = (a: number, b: number) => Math.floor(a + r() * (b - a + 1));
  const iso = (ms: number) => new Date(ms).toISOString();
  let seq = 0;
  const id = (p: string) => `${p}_${(++seq).toString(36).padStart(4, '0')}`;

  const admins: Admin[] = [
    { id: 'adm_owner', name: 'Paul Isaiah', email: 'paul@velo.events', role: 'owner', status: 'active', createdAt: iso(now - 200 * DAY) },
    { id: 'adm_fin', name: 'Kemi Adebayo', email: 'kemi@velo.events', role: 'finance', status: 'active', createdAt: iso(now - 150 * DAY) },
    { id: 'adm_trust', name: 'Chidi Nwosu', email: 'chidi@velo.events', role: 'trust', status: 'active', createdAt: iso(now - 120 * DAY) },
    { id: 'adm_support', name: 'Zainab Bello', email: 'zainab@velo.events', role: 'support', status: 'active', createdAt: iso(now - 60 * DAY) },
    { id: 'adm_old', name: 'Femi Lawal', email: 'femi@velo.events', role: 'support', status: 'disabled', createdAt: iso(now - 180 * DAY) },
  ];

  const users: User[] = [];
  for (let i = 0; i < 64; i++) {
    const name = `${pick(first)} ${pick(last)}`;
    const created = now - between(2, 240) * DAY;
    users.push({
      id: id('usr'),
      name,
      email: `${name.toLowerCase().replace(/\s+/g, '.')}${i}@example.com`,
      phone: r() > 0.3 ? `+234 80${between(10, 99)} ${between(100, 999)} ${between(1000, 9999)}` : undefined,
      city: pick(cities),
      role: i < hostNames.length ? 'organizer' : 'attendee',
      status: 'active',
      createdAt: iso(created),
      lastSeenAt: iso(Math.max(created, now - between(0, 30) * DAY - between(0, 86_000) * 1000)),
      ticketsBought: 0,
      spent: 0,
    });
  }
  users[40]!.status = 'suspended';
  users[40]!.suspendedReason = 'Chargebacks on 3 orders using different cards.';

  const kycMix: KycStatus[] = ['verified', 'verified', 'verified', 'verified', 'verified', 'pending', 'pending', 'pending', 'verified', 'unverified', 'rejected', 'pending'];
  const banks = ['GTBank', 'Access Bank', 'Zenith Bank', 'Kuda', 'Moniepoint', 'First Bank'];
  const hosts: Host[] = hostNames.map((name, i) => {
    const owner = users[i]!;
    const kyc = kycMix[i]!;
    return {
      id: id('hst'),
      userId: owner.id,
      name,
      ownerName: owner.name,
      email: owner.email,
      city: owner.city,
      kyc,
      kycSubmittedAt: kyc === 'unverified' ? undefined : iso(now - between(0, 9) * DAY - between(0, 80_000) * 1000),
      kycDocument: kyc === 'unverified' ? undefined : pick(['CAC certificate', 'National ID (NIN)', "Driver's licence", 'International passport']),
      kycNote: kyc === 'rejected' ? 'CAC number does not match the business name.' : undefined,
      bank: kyc === 'unverified' ? undefined : { bankName: pick(banks), accountLast4: String(between(1000, 9999)), accountName: owner.name.toUpperCase() },
      bankHistory: [],
      balanceOwed: 0,
      createdAt: owner.createdAt,
    };
  });

  const events: Event[] = eventSeeds.map(([title, category, price], i) => {
    const host = hosts[i % hosts.length]!;
    const city = i % 5 === 0 ? 'Abuja' : host.city;
    const offset = i < 9 ? -between(3, 60) : between(1, 45);
    const startMs = now + offset * DAY;
    const capacity = pick([80, 120, 150, 200, 300, 500, 800]);
    let status: EventStatus = offset < 0 ? 'ended' : 'published';
    if (i === 16) status = 'draft';
    if (i === 13) status = 'cancelled';
    if (i === 25) status = 'suspended';
    const sold = status === 'draft' ? 0 : Math.floor(capacity * (status === 'ended' ? 0.6 + r() * 0.4 : 0.1 + r() * 0.7));
    return {
      id: id('evt'),
      title,
      hostId: host.id,
      hostName: host.name,
      city,
      venue: pick(venues[city] ?? venues.Lagos!),
      category,
      start: iso(startMs),
      status,
      featured: i === 0 || i === 3 || i === 18,
      capacity,
      sold,
      gross: 0,
      suspendedReason: status === 'suspended' ? 'Promises guaranteed returns. Multiple scam reports.' : undefined,
      createdAt: iso(startMs - between(14, 60) * DAY),
      // Price lives on orders; carried here only while seeding.
      ...({ _price: price } as object),
    } as Event;
  });

  const attendees = users.filter((u) => u.role === 'attendee');
  const code = () => Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(r() * 31)]).join('');
  const gates = ['Main gate', 'Main gate', 'VIP gate'];
  const staff = ['Door · Tobi', 'Door · Ruth', 'Door · Host'];
  /** One ticket per seat. For past events most were scanned in at the door. */
  function tickets(quantity: number, buyer: User, price: number, startedAt: number | null): Ticket[] {
    return Array.from({ length: quantity }, (_, k) => {
      const guest = k === 0 ? buyer : { name: `${pick(first)} ${pick(last)}`, email: '' };
      const scanned = startedAt !== null && r() < 0.86;
      const at = (startedAt ?? 0) + between(0, 150) * 60_000;
      return {
        code: `VELO-${code()}`,
        tierName: price === 0 ? 'Free' : r() < 0.15 ? 'VIP' : 'General admission',
        attendeeName: guest.name,
        attendeeEmail: guest.email || buyer.email,
        status: scanned ? 'used' : 'valid',
        scans: scanned
          ? [
              { at: iso(at), gate: pick(gates), result: 'admitted' as const, scannedBy: pick(staff) },
              ...(r() < 0.05 ? [{ at: iso(at + between(5, 90) * 60_000), gate: pick(gates), result: 'already_used' as const, scannedBy: pick(staff) }] : []),
            ]
          : [],
      };
    });
  }
  const orders: Order[] = [];
  for (const e of events) {
    const price = (e as Event & { _price: number })._price;
    delete (e as Partial<Event & { _price: number }>)._price;
    let left = e.sold;
    const startMs = new Date(e.start).getTime();
    while (left > 0) {
      const quantity = Math.min(left, pick([1, 1, 1, 2, 2, 3, 4]));
      left -= quantity;
      const buyer = pick(attendees);
      const subtotal = price * quantity;
      const fee = serviceFee(subtotal);
      const commission = Math.round(subtotal * 0.03);
      // Sales spread over the ~25 days before the event (or before today, for upcoming events).
      const createdAt = Math.min(now - between(1, 5) * 3600_000, startMs) - between(0, 25) * DAY - between(0, 86_000) * 1000;
      orders.push({
        id: id('ord'),
        reference: `VLO-${between(100000, 999999)}`,
        eventId: e.id,
        eventTitle: e.title,
        buyerId: buyer.id,
        buyerName: buyer.name,
        buyerEmail: buyer.email,
        quantity,
        subtotal,
        fee,
        total: subtotal + fee,
        commission,
        payout: subtotal - commission,
        status: price === 0 ? 'free' : 'paid',
        channel: price === 0 ? 'free' : pick(['card', 'card', 'card', 'bank_transfer', 'ussd'] as const),
        tickets: tickets(quantity, buyer, price, startMs < now ? startMs : null),
        createdAt: iso(createdAt),
      });
      buyer.ticketsBought += quantity;
      buyer.spent += subtotal + fee;
    }
    e.gross = orders.filter((o) => o.eventId === e.id).reduce((s, o) => s + o.subtotal, 0);
  }
  orders.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const paid = orders.filter((o) => o.status === 'paid');
  for (const [k, reason] of ['Event date clashes with a wedding.', 'Bought two by mistake.', 'Host moved the venue to another city.'].entries()) {
    const o = paid[k * 7 + 2];
    if (o) {
      o.status = 'refund_requested';
      o.refundReason = reason;
    }
  }
  const refunded = paid[40];
  if (refunded) {
    refunded.status = 'refunded';
    refunded.refundReason = 'Duplicate charge.';
    refunded.refundedAt = iso(new Date(refunded.createdAt).getTime() + DAY);
  }

  const payouts: Payout[] = [];
  for (const e of events) {
    if (e.gross <= 0 || e.status === 'draft') continue;
    const host = hosts.find((h) => h.id === e.hostId)!;
    const amount = orders.filter((o) => o.eventId === e.id && o.status === 'paid').reduce((s, o) => s + o.payout, 0);
    const startMs = new Date(e.start).getTime();
    const scheduled = startMs + 2 * DAY;
    let status: Payout['status'] = scheduled < now ? 'paid' : 'scheduled';
    if (e.status === 'suspended') status = 'on_hold';
    if (scheduled < now && scheduled > now - 4 * DAY) status = 'processing';
    payouts.push({
      id: id('pay'),
      hostId: host.id,
      hostName: host.name,
      eventId: e.id,
      eventTitle: e.title,
      amount,
      status,
      scheduledFor: iso(scheduled),
      paidAt: status === 'paid' ? iso(scheduled + 6 * 3600_000) : undefined,
      holdReason: status === 'on_hold' ? 'Event suspended pending scam review.' : undefined,
      bankLabel: host.bank ? `${host.bank.bankName} ••${host.bank.accountLast4}` : 'No bank account',
    });
  }
  const failed = payouts.find((p) => p.status === 'paid' && p.amount > 100_000);
  if (failed) {
    failed.status = 'failed';
    failed.paidAt = undefined;
    failed.failureReason = 'Bank rejected the transfer: account name mismatch.';
  }

  const ev = (t: string) => events.find((e) => e.title === t)!;
  const reports: Report[] = [
    { reason: 'scam', target: ev('Crypto Millionaire Bootcamp'), detail: 'They promise 10x returns in 30 days and ask for a "deposit" on WhatsApp.', reporter: 0, days: 3, status: 'resolved' as const },
    { reason: 'scam', target: ev('FREE iPhone Giveaway Party'), detail: 'Ticket says free iPhone for every guest. Nobody I know got one last time.', reporter: 1, days: 0.2, status: 'open' as const },
    { reason: 'wrong_info', target: ev('Highlife Revival'), detail: 'Venue on the ticket is wrong, the host posted a new one on Instagram.', reporter: 2, days: 1, status: 'open' as const },
    { reason: 'inappropriate', target: ev('Comedy Roast Night'), detail: 'Poster uses a photo of me without permission.', reporter: 3, days: 2, status: 'open' as const },
    { reason: 'spam', target: ev('Owambe Masterclass'), detail: 'Same event posted three times with different prices.', reporter: 4, days: 5, status: 'dismissed' as const },
  ].map((x, i) => ({
    id: id('rpt'),
    targetType: 'event' as const,
    targetId: x.target.id,
    targetLabel: x.target.title,
    reason: x.reason as Report['reason'],
    detail: x.detail,
    reporterName: attendees[x.reporter * 3]!.name,
    status: x.status,
    resolution: x.status === 'resolved' ? 'Event suspended and payout held.' : x.status === 'dismissed' ? 'Duplicates removed by the host.' : undefined,
    resolvedBy: x.status === 'open' ? undefined : 'Chidi Nwosu',
    createdAt: iso(now - x.days * DAY - i * 3600_000),
  }));
  const rudeUser = attendees[9]!;
  reports.push({
    id: id('rpt'),
    targetType: 'user',
    targetId: rudeUser.id,
    targetLabel: rudeUser.name,
    reason: 'inappropriate',
    detail: 'Sent abusive messages in the live Q&A at Build Lagos.',
    reporterName: attendees[20]!.name,
    status: 'open',
    createdAt: iso(now - 0.6 * DAY),
  });

  const audit: AuditEntry[] = [
    { at: 3, admin: admins[2]!, action: 'Suspended event', type: 'event', target: ev('Crypto Millionaire Bootcamp'), detail: 'Promises guaranteed returns. Multiple scam reports.' },
    { at: 3, admin: admins[2]!, action: 'Resolved report', type: 'report', target: ev('Crypto Millionaire Bootcamp'), detail: 'Event suspended and payout held.' },
    { at: 5, admin: admins[2]!, action: 'Dismissed report', type: 'report', target: ev('Owambe Masterclass'), detail: 'Duplicates removed by the host.' },
    { at: 6, admin: admins[0]!, action: 'Featured event', type: 'event', target: ev('Detty December Kickoff') },
    { at: 8, admin: admins[1]!, action: 'Refunded order', type: 'order', target: { id: refunded?.id ?? '', title: refunded?.reference ?? '' }, detail: 'Duplicate charge.' },
  ].map((x) => ({
    id: id('aud'),
    at: iso(now - x.at * DAY),
    adminId: x.admin.id,
    adminName: x.admin.name,
    action: x.action,
    targetType: x.type as AuditEntry['targetType'],
    targetId: x.target.id,
    targetLabel: x.target.title,
    detail: x.detail,
  }));

  // ---------- Before-launch extras ----------

  // Two events from unverified hosts waiting for review.
  const unverified = hosts.filter((h) => h.kyc !== 'verified');
  for (const [k, [title, category]] of ([['Lagos Thrift Market', 'Fashion'], ['Midnight Rave: Warehouse 3', 'Music']] as const).entries()) {
    const host = unverified[k % unverified.length]!;
    events.push({
      id: id('evt'),
      title,
      hostId: host.id,
      hostName: host.name,
      city: host.city,
      venue: pick(venues[host.city] ?? venues.Lagos!),
      category,
      start: iso(now + between(10, 30) * DAY),
      status: 'in_review',
      featured: false,
      capacity: pick([150, 300, 1000]),
      sold: 0,
      gross: 0,
      createdAt: iso(now - between(1, 20) * 3600_000),
    });
  }

  // Bank account changes. One host switched accounts the day before a big payout: a red flag.
  for (const h of hosts) {
    if (!h.bank) continue;
    h.bankHistory.push({ at: h.kycSubmittedAt ?? h.createdAt, to: `${h.bank.bankName} ••${h.bank.accountLast4}`, verifiedBy: 'otp' });
  }
  const switcher = hosts.find((h) => h.kyc === 'verified' && payouts.some((p) => p.hostId === h.id && p.status === 'scheduled'));
  if (switcher?.bank) {
    const old = `${switcher.bank.bankName} ••${switcher.bank.accountLast4}`;
    switcher.bank = { bankName: 'Moniepoint', accountLast4: String(between(1000, 9999)), accountName: 'BEST EVENTS VENTURES' };
    const now2 = `${switcher.bank.bankName} ••${switcher.bank.accountLast4}`;
    switcher.bankHistory.push({ at: iso(now - 20 * 3600_000), from: old, to: now2, verifiedBy: 'none' });
    for (const p of payouts) if (p.hostId === switcher.id && p.status !== 'paid') p.bankLabel = now2;
  }
  const owing = hosts.find((h) => h.kyc === 'verified' && h !== switcher);
  if (owing) owing.balanceOwed = 23_280;

  // Paystack plumbing: webhooks, stuck checkouts, a failed refund and chargebacks.
  const paidNow = orders.filter((o) => o.status === 'paid');
  const webhooks: WebhookLog[] = paidNow.slice(0, 30).map((o, k) => ({
    id: id('whk'),
    event: 'charge.success' as const,
    reference: o.reference,
    receivedAt: o.createdAt,
    status: k === 6 ? ('failed' as const) : ('processed' as const),
    error: k === 6 ? 'Timed out writing tickets (database lock). Buyer was charged but has no tickets.' : undefined,
    attempts: k === 6 ? 5 : 1,
  }));
  const failedRefund = paidNow[55];
  if (failedRefund) {
    failedRefund.status = 'refunded';
    failedRefund.refundReason = 'Buyer could not attend.';
    failedRefund.refundedAt = iso(now - 2 * DAY);
    failedRefund.refundStatus = 'failed';
    failedRefund.refundFailureReason = 'Card issuer declined the reversal. Pay back by bank transfer or retry.';
    webhooks.unshift({ id: id('whk'), event: 'refund.failed', reference: failedRefund.reference, receivedAt: iso(now - 2 * DAY + 3600_000), status: 'processed', attempts: 1 });
  }
  webhooks.unshift({ id: id('whk'), event: 'transfer.failed', reference: 'TRF-88213', receivedAt: iso(now - 26 * 3600_000), status: 'processed', attempts: 1 });
  webhooks.sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));

  const live = events.filter((e) => e.status === 'published' && e.gross > 0);
  const paymentAttempts: PaymentAttempt[] = Array.from({ length: 5 }, (_, k) => {
    const e = live[k % live.length]!;
    const buyer = pick(attendees);
    return {
      id: id('pat'),
      reference: `VLO-${between(100000, 999999)}`,
      eventId: e.id,
      eventTitle: e.title,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      amount: between(1, 3) * 5000 + 175,
      createdAt: iso(now - between(1, 40) * 3600_000),
      status: k === 4 ? 'abandoned' : 'pending',
    };
  });

  const disputes: Dispute[] = [paidNow[12], paidNow[80], paidNow[120]].filter(Boolean).map((o, k) => ({
    id: id('dsp'),
    orderId: o!.id,
    reference: o!.reference,
    eventTitle: o!.eventTitle,
    buyerName: o!.buyerName,
    amount: o!.total,
    reason: ['Buyer says they did not make this purchase.', 'Buyer says the event did not happen.', 'Duplicate charge claimed by the bank.'][k]!,
    openedAt: iso(now - (k + 1) * DAY),
    dueBy: iso(now + (2 - k) * DAY + 6 * 3600_000),
    status: k === 2 ? 'won' : 'open',
    note: k === 2 ? 'Sent door scan times and ticket email. Bank sided with us.' : undefined,
  }));

  const privacyRequests: PrivacyRequest[] = [
    { u: attendees[14]!, type: 'export' as const, days: 4, status: 'pending' as const },
    { u: attendees[22]!, type: 'delete' as const, days: 26, status: 'pending' as const },
    { u: attendees[31]!, type: 'delete' as const, days: 40, status: 'completed' as const },
  ].map((x) => ({
    id: id('prv'),
    userId: x.u.id,
    userName: x.u.name,
    email: x.u.email,
    type: x.type,
    receivedAt: iso(now - x.days * DAY),
    dueBy: iso(now - x.days * DAY + 30 * DAY),
    status: x.status,
    completedAt: x.status === 'completed' ? iso(now - (x.days - 3) * DAY) : undefined,
  }));

  // ---------- Emails Velo sent, with what the provider reported ----------
  const emails: EmailLog[] = [];
  const recentOrders = [...orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 70);
  for (const o of recentOrders) {
    if (o.status === 'cancelled') continue;
    const sentAt = iso(new Date(o.createdAt).getTime() + 40_000);
    emails.push({ id: id('eml'), to: o.buyerEmail, userId: o.buyerId, orderId: o.id, eventId: o.eventId, kind: 'tickets', subject: `Your tickets for ${o.eventTitle}`, sentAt, status: r() < 0.55 ? 'opened' : 'delivered' });
    if (o.status !== 'free') emails.push({ id: id('eml'), to: o.buyerEmail, userId: o.buyerId, orderId: o.id, eventId: o.eventId, kind: 'receipt', subject: `Receipt ${o.reference}`, sentAt, status: 'delivered' });
    if (o.status === 'refunded' && o.refundedAt) emails.push({ id: id('eml'), to: o.buyerEmail, userId: o.buyerId, orderId: o.id, eventId: o.eventId, kind: 'refund', subject: `Your refund for ${o.eventTitle}`, sentAt: o.refundedAt, status: 'opened' });
  }
  // The classic support ticket: "I never got my tickets." The address bounced.
  const bounced = recentOrders.filter((o) => o.status === 'paid').slice(3, 5);
  const bounceReasons = ['550 5.1.1 Mailbox does not exist. The address may be misspelt.', '552 5.2.2 Mailbox full.'];
  bounced.forEach((o, k) => {
    for (const e of emails) if (e.orderId === o.id) Object.assign(e, { status: 'bounced', bounceReason: bounceReasons[k] });
  });
  const complainer = recentOrders.find((o) => o.status === 'paid' && !bounced.includes(o));
  const upcoming = events.filter((e) => e.status === 'published' && new Date(e.start).getTime() > now).slice(0, 4);
  for (const e of upcoming) {
    for (const o of orders.filter((x) => x.eventId === e.id && (x.status === 'paid' || x.status === 'free')).slice(0, 6)) {
      emails.push({ id: id('eml'), to: o.buyerEmail, userId: o.buyerId, orderId: o.id, eventId: e.id, kind: 'host_broadcast', subject: `${e.hostName}: parking and gate times for ${e.title}`, sentAt: iso(now - between(2, 30) * 3600_000), status: o === complainer ? 'spam_complaint' : r() < 0.5 ? 'opened' : 'delivered' });
    }
  }
  if (complainer && !emails.some((e) => e.status === 'spam_complaint')) {
    emails.push({ id: id('eml'), to: complainer.buyerEmail, userId: complainer.buyerId, orderId: complainer.id, eventId: complainer.eventId, kind: 'reminder', subject: `${complainer.eventTitle} is tomorrow`, sentAt: iso(now - 9 * 3600_000), status: 'spam_complaint' });
  }
  for (const p of payouts.filter((x) => x.status === 'paid').slice(0, 8)) {
    const h = hosts.find((x) => x.id === p.hostId)!;
    emails.push({ id: id('eml'), to: h.email, userId: h.userId, eventId: p.eventId, kind: 'payout', subject: `Your payout for ${p.eventTitle} is on its way`, sentAt: p.paidAt ?? p.scheduledFor, status: 'opened' });
  }
  for (let k = 0; k < 10; k++) {
    const u = pick(users);
    emails.push({ id: id('eml'), to: u.email, userId: u.id, kind: 'sign_in', subject: 'Your Velo sign-in code', sentAt: iso(now - between(1, 72) * 3600_000), status: k === 0 ? 'queued' : 'delivered' });
  }
  emails.sort((a, b) => b.sentAt.localeCompare(a.sentAt));
  const suppressed: SuppressedAddress[] = emails
    .filter((e) => e.status === 'bounced' || e.status === 'spam_complaint')
    .reduce<SuppressedAddress[]>((list, e) => (list.some((x) => x.email === e.to) ? list : [...list, { email: e.to, reason: e.status === 'bounced' ? 'bounced' : 'spam_complaint', since: e.sentAt }]), []);

  // ---------- Staff notes ----------
  const notes: Note[] = [];
  const note = (targetType: Note['targetType'], targetId: string, adminIdx: number, body: string, hoursAgo: number) => {
    const a = admins[adminIdx]!;
    notes.push({ id: id('not'), targetType, targetId, adminId: a.id, adminName: a.name, body, at: iso(now - hoursAgo * 3600_000) });
  };
  if (switcher) note('host', switcher.id, 1, 'Host emailed from a new Gmail address asking to bring the payout forward. Did not reply from that address. Waiting for a call back on the number from sign-up.', 6);
  if (failedRefund) {
    note('order', failedRefund.id, 1, 'Paystack says the card issuer blocked the reversal. Asked the buyer for bank details on WhatsApp from the support line.', 30);
    note('order', failedRefund.id, 3, 'Buyer called again. Told them finance is on it and to expect it within 3 working days.', 4);
  }
  const suspendedUser = users.find((u) => u.status === 'suspended');
  if (suspendedUser) note('user', suspendedUser.id, 2, 'Second account linked to the same phone number as a host we removed for a fake event in October.', 50);
  if (bounced[0]) note('order', bounced[0].id, 3, 'Buyer called: never got the ticket email. Address on the order bounced. Confirm the right email with them before resending.', 2);

  // ---------- Promo codes (Velo pays the discount) ----------
  const promoEvent = events.find((e) => e.status === 'published' && e.gross > 0 && new Date(e.start).getTime() > now);
  const promos: PromoCode[] = [
    { id: id('prm'), code: 'DETTY10', kind: 'percent', value: 10, maxDiscount: 2000, usageLimit: 500, used: 213, discountGiven: 287_400, expiresAt: iso(now + 28 * DAY), status: 'active', note: 'December campaign with Pulse NG.', createdBy: 'Paul Isaiah', createdAt: iso(now - 12 * DAY) },
    { id: id('prm'), code: 'WELCOME1K', kind: 'amount', value: 1000, usageLimit: 1000, used: 641, discountGiven: 641_000, status: 'active', note: 'First order on the app.', createdBy: 'Kemi Adebayo', createdAt: iso(now - 60 * DAY) },
    ...(promoEvent ? [{ id: id('prm'), code: 'TOLUFIT25', kind: 'percent' as const, value: 25, maxDiscount: 5000, eventId: promoEvent.id, eventTitle: promoEvent.title, usageLimit: 50, used: 50, discountGiven: 62_500, status: 'active' as const, note: 'Influencer code, capped at 50.', createdBy: 'Kemi Adebayo', createdAt: iso(now - 9 * DAY) }] : []),
    { id: id('prm'), code: 'CAMPUS500', kind: 'amount', value: 500, used: 88, discountGiven: 44_000, status: 'paused', note: 'Paused: shared on a coupon site.', createdBy: 'Kemi Adebayo', createdAt: iso(now - 20 * DAY) },
    { id: id('prm'), code: 'LAUNCH50', kind: 'percent', value: 50, maxDiscount: 5000, usageLimit: 200, used: 200, discountGiven: 731_000, expiresAt: iso(now - 70 * DAY), status: 'ended', createdBy: 'Paul Isaiah', createdAt: iso(now - 110 * DAY) },
  ];

  // ---------- Posts other people can see: live Q&A and host reviews ----------
  const content: ContentItem[] = [];
  const liveish = events.filter((e) => e.status === 'published' || e.status === 'ended');
  const questionTexts: [string, string[]][] = [
    ['Will the slides be shared after the session?', []],
    ['What time does the second act start?', []],
    ['How do you price your first product when nobody knows you?', []],
    ['DM me for cheap tickets to every Lagos show, 50% off: wa.me/23480xxxxxxx', ['Spam or scam', 'Spam or scam', 'Spam or scam']],
    ['Is there parking at the venue or should we take a cab?', []],
    ['The guy in the red cap in row 3 is a thief, everyone watch your bags', ['Harassment', 'Names or targets someone']],
    ['Can we get the speaker’s email? It’s ada.speaker@gmail.com right?', ['Shares someone’s personal details']],
    ['Any plans for an Abuja edition?', []],
  ];
  questionTexts.forEach(([text, reasons], k) => {
    const e = liveish[k % liveish.length]!;
    const u = pick(attendees);
    content.push({ id: id('cnt'), kind: 'question', eventId: e.id, eventTitle: e.title, hostId: e.hostId, hostName: e.hostName, userId: u.id, authorName: k === 6 ? 'Anonymous' : u.name, text, createdAt: iso(now - between(1, 96) * 3600_000), flags: reasons.length, flagReasons: reasons, status: 'visible' });
  });
  const ended = events.filter((e) => e.status === 'ended');
  const reviewTexts: [number, string, string[]][] = [
    [5, 'Best night out this year. Sound was clean and entry took two minutes.', []],
    [4, 'Great vibe, but the bar queue was long.', []],
    [1, 'SCAM. Organiser is a fraud, they stole my money. Call me 0803 xxx xxxx and I will tell you everything about him and his family.', ['Shares someone’s personal details', 'Harassment']],
    [2, 'Started 2 hours late and nobody told us.', ['Not true']],
    [5, 'Loved it. Coming back next time.', []],
    [1, 'Buy followers cheap at instaboost dot ng', ['Spam or scam', 'Spam or scam']],
  ];
  reviewTexts.forEach(([stars, text, reasons], k) => {
    const e = ended[k % Math.max(1, ended.length)] ?? liveish[0]!;
    const u = pick(attendees);
    content.push({ id: id('cnt'), kind: 'review', eventId: e.id, eventTitle: e.title, hostId: e.hostId, hostName: e.hostName, userId: u.id, authorName: u.name, text, stars, createdAt: iso(now - between(1, 20) * DAY), flags: reasons.length, flagReasons: reasons, status: 'visible' });
  });
  const already = content.find((c) => c.kind === 'question' && c.flags === 0 && c.text.startsWith('Any plans'));
  if (already) Object.assign(already, { text: 'Abeg who has weed for after', flags: 2, flagReasons: ['Illegal goods'], status: 'hidden', hiddenReason: 'Asking for illegal drugs.' });
  content.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  return {
    notes,
    emails,
    suppressed,
    promos,
    content,
    admins,
    webhooks,
    paymentAttempts,
    disputes,
    privacyRequests,
    users,
    hosts,
    events,
    orders,
    payouts,
    reports,
    audit,
    settings: { commissionPercent: 3, payoutDelayDays: 2, reviewUnverifiedHosts: true, requireKycForPaidEvents: true },
  };
}

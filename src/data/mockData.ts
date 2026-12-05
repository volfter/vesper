import dayjs from 'dayjs';

import type { PaydayRule, Payment } from '@/types';
import { toISODate } from '@/utils/dateEngine';

export const DEMO_WORKSPACE_ID = 'ws_vesper_personal';
export const DEMO_USER_ID = 'user_rajan';

const now = dayjs();

/** Seeded records are created "now", so sync sees them as the oldest edits. */
const DEMO_UPDATED_AT = now.toISOString();

/** Start of the month `monthsAgo` back, moved to `day` (kept ≤ 28 to stay safe). */
function monthsAgo(months: number, day: number): string {
  return toISODate(now.subtract(months, 'month').startOf('month').date(day));
}

function inDays(days: number): string {
  return toISODate(now.add(days, 'day'));
}

/**
 * Demo workspace. Dates are relative to "today" so the screen always has
 * something to show right after install.
 */
export const DEMO_PAYMENTS: Payment[] = [
  {
    id: 'pay_rent',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Аренда квартиры',
    category: 'Аренда',
    amount: 42_000,
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 5,
    startDate: monthsAgo(8, 5),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_utilities',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Коммуналка',
    category: 'Коммуналка',
    amount: null,
    variance: null,
    isApproximate: true,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 10,
    startDate: monthsAgo(12, 10),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_internet',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Домашний интернет',
    category: 'Подписки',
    amount: 890,
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 3,
    startDate: monthsAgo(14, 3),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_mobile',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Мобильная связь',
    category: 'Связь',
    amount: 650,
    variance: 100,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 28,
    startDate: monthsAgo(9, 28),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_english',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Курс английского',
    category: 'Обучение',
    amount: 8_000,
    variance: 500,
    isApproximate: true,
    scheduleType: 'interval',
    intervalValue: 2,
    intervalUnit: 'week',
    dayOfMonth: null,
    startDate: inDays(-9),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_osago',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'ОСАГО',
    category: 'Страховка',
    amount: 11_200,
    variance: null,
    isApproximate: false,
    scheduleType: 'once',
    intervalValue: 1,
    intervalUnit: 'year',
    dayOfMonth: null,
    startDate: inDays(9),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
  {
    id: 'pay_plus',
    workspaceId: DEMO_WORKSPACE_ID,
    userId: DEMO_USER_ID,
    title: 'Яндекс Плюс',
    category: 'Подписки',
    amount: 399,
    variance: null,
    isApproximate: false,
    scheduleType: 'monthly_date',
    intervalValue: 1,
    intervalUnit: 'month',
    dayOfMonth: 1,
    startDate: monthsAgo(18, 1),
    endDate: null,
    isActive: true,
    updatedAt: DEMO_UPDATED_AT,
  },
];

export const DEMO_PAYDAY_RULES: PaydayRule[] = [
  {
    id: 'payday_salary',
    type: 'monthly_date',
    dayOfMonth: 10,
    exactDate: null,
    time: '09:00',
    isEnabled: true,
  },
  {
    id: 'payday_advance',
    type: 'monthly_date',
    dayOfMonth: 25,
    exactDate: null,
    time: '12:00',
    isEnabled: true,
  },
  {
    id: 'payday_refund',
    type: 'once',
    dayOfMonth: null,
    exactDate: inDays(6),
    time: '19:00',
    isEnabled: true,
  },
];

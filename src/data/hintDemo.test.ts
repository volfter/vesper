import { describe, expect, it } from '@jest/globals';

import { buildHintDemo } from '@/data/hintDemo';
import { collectCategories } from '@/utils/categories';
import type { DateRange } from '@/utils/dateEngine';
import { isUUID } from '@/utils/uuid';

const TODAY = '2026-03-10';
const RANGE: DateRange = { start: TODAY, end: '2026-03-24' };

describe('buildHintDemo', () => {
  it('dresses an empty home screen with tabs, charges and receipts', () => {
    const demo = buildHintDemo(RANGE, TODAY);

    expect(collectCategories(demo.rows.map((row) => row.payment))).toEqual([
      'Подписки',
      'Дом',
      'Транспорт',
    ]);
    expect(demo.rows).toHaveLength(4);
    expect(demo.rows.every(({ payment }) => payment.kind === 'expense')).toBe(true);
    // The amountless bill keeps the «+ N без суммы» plate of the stats alive.
    expect(demo.summary.totalCount).toBe(4);
    expect(demo.summary.unpriced).toHaveLength(1);
    expect(demo.periodIncome.totals).toEqual({ RUB: 86_200 });
    expect(demo.nextIncome?.dueDate).toBe('2026-03-12');
  });

  it('keeps every date inside the real window', () => {
    const demo = buildHintDemo(RANGE, TODAY);
    for (const { occurrence } of demo.rows) {
      expect(occurrence.dueDate >= RANGE.start && occurrence.dueDate <= RANGE.end).toBe(true);
    }
  });

  it('stacks a one-day window and keeps a past one in its own bounds', () => {
    const day = buildHintDemo({ start: TODAY, end: TODAY }, TODAY);
    expect(day.rows.map(({ occurrence }) => occurrence.dueDate)).toEqual(Array(4).fill(TODAY));

    const past = buildHintDemo({ start: '2026-01-01', end: '2026-01-10' }, TODAY);
    expect(past.rows).toHaveLength(4);
    for (const { occurrence } of past.rows) {
      expect(occurrence.dueDate >= '2026-01-01' && occurrence.dueDate <= '2026-01-10').toBe(true);
    }
  });

  it('never looks like a record of the user: no uuid, a foreign workspace', () => {
    const demo = buildHintDemo(RANGE, TODAY);
    for (const payment of demo.payments) {
      expect(isUUID(payment.id)).toBe(false);
      expect(payment.workspaceId).toBe('ws_vesper_hint_demo');
      expect(payment.userId).toBe('user_vesper_hint_demo');
    }
  });
});

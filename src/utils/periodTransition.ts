import { DEFAULT_PERIOD_DAYS, periodEnd, type DateRange, type ISODate } from './dateEngine';

/** Какое следующее окно предлагает плашка под блоком статистики. */
export type NewPeriodMode = 'start' | 'extend' | 'fresh';

/** Одна строка траты в ленте: здесь важны только её дата и отметка оплаты. */
export interface ChargeWindowRow {
  dueDate: ISODate;
  isPaid: boolean;
}

/** Что говорит плашка и что одно нажатие записывает в хранилище. */
interface NewPeriodPlanBase {
  /** Границы, которые сохраняет нажатие, что бы ни говорил текст. */
  targetStart: ISODate;
  targetEnd: ISODate;
  /** День закрытия неизвестен: шит открывается на его конечной границе. */
  opensSheet: boolean;
}

export type NewPeriodPlan =
  | (NewPeriodPlanBase & {
      /** Поступление пришло раньше начала окна: открываем окно с него. */
      mode: 'start';
      incomeDate: ISODate;
      followingIncomeDate: ISODate | null;
    })
  | (NewPeriodPlanBase & {
      /** Окно уже начинается с поступления: растягиваем его до следующего. */
      mode: 'extend';
      incomeDate: ISODate;
      followingIncomeDate: ISODate;
    })
  | (NewPeriodPlanBase & {
      /** Всё оплачено или окно закончилось: начинаем заново с сегодня. */
      mode: 'fresh';
    });

export interface NewPeriodInput {
  today: ISODate;
  range: DateRange;
  /** Ближайшее поступление начиная с сегодня, если пользователь вообще получает деньги. */
  nextIncomeDate: ISODate | null;
  /** Следующее за ним поступление, если расписание уже его знает. */
  followingIncomeDate: ISODate | null;
  /**
   * Все строки трат ленты, включая просроченные долги. Только строки внутри
   * `[range.start .. range.end]` решают, закрыто ли само окно.
   */
  charges: readonly ChargeWindowRow[];
}

/**
 * Плашка под блоком статистики: окно сделало своё дело.
 * Пришло поступление — открыть окно с него или растянуть до следующего;
 * все траты окна оплачены или само окно закончилось — начать заново с сегодня.
 * Просроченные долги прошлых периодов её никогда не сдерживают.
 */
export function resolveNewPeriodPlan({
  today,
  range,
  nextIncomeDate,
  followingIncomeDate,
  charges,
}: NewPeriodInput): NewPeriodPlan | null {
  if (nextIncomeDate !== null && today >= nextIncomeDate) {
    if (range.start < nextIncomeDate) {
      return {
        mode: 'start',
        incomeDate: nextIncomeDate,
        followingIncomeDate,
        targetStart: nextIncomeDate,
        targetEnd: followingIncomeDate ?? periodEnd(nextIncomeDate, DEFAULT_PERIOD_DAYS),
        opensSheet: followingIncomeDate === null,
      };
    }
    if (
      range.start === nextIncomeDate &&
      followingIncomeDate !== null &&
      range.end !== followingIncomeDate
    ) {
      return {
        mode: 'extend',
        incomeDate: nextIncomeDate,
        followingIncomeDate,
        targetStart: nextIncomeDate,
        targetEnd: followingIncomeDate,
        opensSheet: false,
      };
    }
  }

  const window = charges.filter(
    (charge) => charge.dueDate >= range.start && charge.dueDate <= range.end,
  );
  const windowSettled = window.length > 0 && window.every((charge) => charge.isPaid);
  if (windowSettled || today > range.end) {
    return {
      mode: 'fresh',
      targetStart: today,
      targetEnd: range.end >= today ? range.end : periodEnd(today, DEFAULT_PERIOD_DAYS),
      opensSheet: true,
    };
  }
  return null;
}

/** Как повторяется платёж. */
export type ScheduleType = 'once' | 'interval' | 'monthly_date';

/** Размер шага для расписаний `interval`. */
export type IntervalUnit = 'day' | 'week' | 'month' | 'year';

/** Направление денег у записи: расход к оплате или приход. */
export type PaymentKind = 'expense' | 'income';

export type Currency = 'RUB' | 'USD' | 'EUR' | 'KZT';

/** Двоичный переключатель расписания, общий для обеих форм записей. */
export type RepeatMode = 'once' | 'recurring';

/**
 * Плановая денежная запись внутри workspace: обязательство оплатить
 * («Аренда», «Коммуналка») или приход («Зарплата»).
 * Суммы хранятся в целых единицах валюты записи, а не в копейках.
 */
export interface Payment {
  id: string;
  workspaceId: string;
  userId: string;
  /** `expense` — расход, `income` — поступление. */
  kind: PaymentKind;
  title: string;
  /**
   * Необязательная группировка ленты («Кредиты», «Подписки», «Коммуналка»).
   * `undefined` значит, что платёж живёт только на вкладке «Платежи».
   */
  category?: string;
  /** Пустое поле формы сохраняет `null`, без флага приблизительности и вилки. */
  amount: number | null;
  currency: Currency;
  /** Необязательный разброс для приблизительной суммы; точный/пустой ввод сохраняет `null`. */
  variance: number | null;
  /** True, когда сумма приблизительная и должна рисоваться с "≈". */
  isApproximate: boolean;
  scheduleType: ScheduleType;
  /** Положительный шаг для расписаний `interval`, иначе игнорируется. */
  intervalValue: number;
  intervalUnit: IntervalUnit;
  /**
   * Якорный день месяца для `monthly_date` (1–31).
   * `null` выводит день из `startDate`. Значения больше длины месяца
   * прижимаются к последнему дню (банковское правило конца месяца).
   */
  dayOfMonth: number | null;
  /** ISO-дата (YYYY-MM-DD). Первое возможное вхождение, используется как якорь расписания. */
  startDate: string;
  /**
   * ISO-дата (YYYY-MM-DD), начало неподтверждённого окна даты поступления;
   * `startDate` остаётся якорем и концом окна. `Boolean(windowStartDate)` значит,
   * что дата получения ещё не подтверждена: подтверждение обновляет `startDate`
   * и очищает `windowStartDate`.
   */
  windowStartDate?: string | null;
  /** ISO-дата (YYYY-MM-DD). После неё вхождения не генерируются; `null` = бессрочно (#12). */
  endDate: string | null;
  /** Платежи на паузе не дают вхождений. */
  isActive: boolean;
  /**
   * Напоминать в сам день платежа, а не за `remindDaysBefore` дней до него.
   * Используют поступления; расходы держат свой срок для каждого платежа.
   */
  remindOnDate: boolean;
  /**
   * Напоминание для конкретного платежа (#41). По умолчанию выключено: платёж
   * объявляется, только когда включён общий переключатель и этот флаг true.
   */
  remindEnabled?: boolean;
  /** Срок в днях (1–30); `3`, когда напоминание включено. */
  remindDaysBefore?: number;
  /**
   * Локальное время напоминания этой записи, "HH:mm". `undefined` держит время
   * из общих настроек, так что старые записи не требуют миграции.
   */
  remindTime?: string;
  /**
   * Абсолютный локальный момент напоминания, "YYYY-MM-DDTHH:mm". Если он ещё в будущем,
   * ближайшее вхождение объявляется в этот момент вместо относительного срока;
   * пресеты его очищают.
   */
  remindAt?: string | null;
  /** ISO-дата и время последней правки — маркер last-write-wins для синхронизации (#7). */
  updatedAt: string;
}

/** Поля, которых нет в экспорте и облачных строках старых версий. */
export type PaymentDefaults = Pick<
  Payment,
  | 'kind'
  | 'currency'
  | 'endDate'
  | 'windowStartDate'
  | 'isActive'
  | 'remindOnDate'
  | 'remindEnabled'
  | 'remindDaysBefore'
>;

/** Отсутствующие поля остаются отличимыми от явных false/null до слияния. */
export type CompatiblePayment = Omit<Payment, keyof PaymentDefaults> & Partial<PaymentDefaults>;

/**
 * Значения, которые выдаёт форма платежа. Id, workspace и пользователя прикрепляет
 * хранилище, так что форма не зависит от деталей сохранения.
 */
export interface PaymentFormValues {
  kind: PaymentKind;
  title: string;
  /** Необязательная категория; если не передана, платёж остаётся без категории. */
  category?: string;
  /** `null` для пустого поля суммы; иначе положительная сумма в целых единицах. */
  amount: number | null;
  currency: Currency;
  /** Необязательный разброс ± в валюте записи; `null`, если пусто или сумма не приблизительная. */
  variance: number | null;
  isApproximate: boolean;
  scheduleType: ScheduleType;
  dayOfMonth: number | null;
  intervalValue: number;
  intervalUnit: IntervalUnit;
  startDate: string;
  /** Начало неподтверждённого окна даты поступления; `null` или `undefined` — дата точная. */
  windowStartDate?: string | null;
  /** Необязательная дата остановки для повторяющихся расписаний (#12). */
  endDate: string | null;
  /** Состояние переключателя паузы; правка платежа на паузе оставляет его на паузе (#12). */
  isActive: boolean;
  /** Напоминание в сам день платежа, ставится формой дохода. */
  remindOnDate: boolean;
  /** Переключатель напоминания для платежа; если не передан — `false`. */
  remindEnabled?: boolean;
  /** Срок в днях (1–30); если не передан — `3`. */
  remindDaysBefore?: number;
  /** Время записи "HH:mm"; если не передано — время из настроек. */
  remindTime?: string;
  /** Абсолютное напоминание "YYYY-MM-DDTHH:mm", выбранное через «Своё»; `null` = пресеты. */
  remindAt?: string | null;
}

import dayjs from 'dayjs';
import dayOfYear from 'dayjs/plugin/dayOfYear';

dayjs.extend(dayOfYear);

export interface Quote {
  author: string;
  text: string;
}

/** Mood-boosting quote of the day for the header (#2). */
export const QUOTES: readonly Quote[] = [
  { author: 'Питер Друкер', text: 'Лучший способ предсказать будущее — создать его.' },
  { author: 'Аристотель', text: 'Мы — то, что мы делаем изо дня в день. Совершенство — не действие, а привычка.' },
  { author: 'Марк Твен', text: 'Через двадцать лет вы будете больше жалеть о том, чего не сделали.' },
  { author: 'Конфуций', text: 'Путешествие в тысячу ли начинается с первого шага.' },
  { author: 'Уоррен Баффет', text: 'Не откладывайте на завтра то, что можно сделать сегодня.' },
  { author: 'Сенека', text: 'Пока мы откладываем жизнь, она проходит.' },
  { author: 'Теодор Рузвельт', text: 'Делай, что можешь, тем, что имеешь, там, где ты есть.' },
  { author: 'Рэй Крок', text: 'Удача — это остаток от подготовки.' },
  { author: 'Генри Форд', text: 'Кто хочет — ищет возможности, кто не хочет — ищет причины.' },
  { author: 'Нельсон Мандела', text: 'Всегда кажется невозможным, пока не сделано.' },
  { author: 'Уолт Дисней', text: 'Лучший способ начать — перестать говорить и начать делать.' },
  { author: 'Японская пословица', text: 'Упади семь раз, поднимись восемь.' },
  { author: 'Бенджамин Франклин', text: 'Инвестиции в знания платят лучшие дивиденды.' },
  { author: 'Стив Джобс', text: 'Единственный способ делать великое дело — любить то, что вы делаете.' },
  { author: 'Китайская пословица', text: 'Лучшее время посадить дерево было 20 лет назад. Второе лучшее время — сегодня.' },
];

/** Stable quote for a given calendar day. */
export function quoteForDate(iso: string): Quote {
  const dayIndex = dayjs(iso).dayOfYear();
  return QUOTES[dayIndex % QUOTES.length] ?? QUOTES[0]!;
}

import { pluralRu } from '@/utils/format';

/**
 * Правила пароля следуют NIST SP 800-63B (#20): минимальная длина плюс
 * проверка по известным слитым паролям. Без композиционных правил «одна
 * заглавная и одна цифра» — они толкают людей к `Password1!`, а не к длинным
 * парольным фразам.
 */
export const MIN_PASSWORD_LENGTH = 8;

/** Пароли, доминирующие в сливах, в нижнем регистре. */
const COMMON_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '111111',
  '11111111',
  '000000',
  '00000000',
  '121212',
  '654321',
  '666666',
  '88888888',
  '123123',
  '112233',
  '159753',
  '987654321',
  'password',
  'password1',
  'password123',
  'passw0rd',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  '1q2w3e4r',
  '1qaz2wsx',
  'qazwsx',
  'zaq12wsx',
  'asdfgh',
  'asdfghjkl',
  'zxcvbnm',
  '123qwe',
  'qwe123',
  'qweasdzxc',
  'admin',
  'admin123',
  'administrator',
  'root',
  'toor',
  'letmein',
  'welcome',
  'welcome1',
  'welcome123',
  'iloveyou',
  'sunshine',
  'princess',
  'football',
  'baseball',
  'basketball',
  'soccer',
  'hockey',
  'monkey',
  'dragon',
  'master',
  'shadow',
  'superman',
  'batman',
  'trustno1',
  'starwars',
  'whatever',
  'freedom',
  'hello',
  'hello123',
  'charlie',
  'jordan23',
  'michael',
  'jennifer',
  'jessica',
  'ashley',
  'nicole',
  'daniel',
  'thomas',
  'hunter',
  'joshua',
  'michelle',
  'mustang',
  'access',
  '696969',
  'secret',
  'computer',
  'internet',
  'service',
  'samsung',
  'iphone',
  'android',
  'minecraft',
  'fortnite',
  'pokemon',
  'matrix',
  'killer',
  'january',
  'february',
  'march',
  'april',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
  'йцукен',
  'йцукенгшщз',
  'пароль',
  'привет',
  'любовь',
  'россия',
  'москва',
]);

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

/** `P@ss w0rd!` → `pssw0rd`: нижний регистр, только буквы и цифры. */
function normalizePassword(password: string): string {
  return password.toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
}

/** `P@ssw0rd!` → `password`: то же после отмены обычных замен. */
function deLeetPassword(password: string): string {
  return password
    .toLowerCase()
    .replace(/[013457@$!]/g, (char) => LEET[char] ?? char)
    .replace(/[^a-z0-9а-яё]/g, '');
}

/**
 * `true` для слитого пароля как есть (`password`) и для обычных надставок
 * вокруг него (`password123`, `qwerty2026`, `letmein!`, `p@ssw0rd`).
 */
export function isCommonPassword(password: string): boolean {
  const plain = normalizePassword(password);
  if (plain.length === 0) {
    return true;
  }
  for (const candidate of [plain, deLeetPassword(password)]) {
    if (COMMON_PASSWORDS.has(candidate)) {
      return true;
    }
    const stem = candidate.replace(/\d+$/, '');
    if (stem.length >= 4 && COMMON_PASSWORDS.has(stem)) {
      return true;
    }
  }
  // `aaaaaaaa`, `11111111`: один повторённый символ.
  return /^(.)\1+$/.test(plain);
}

/** Отклоняет пароль, собранный из локальной части собственного e-mail аккаунта. */
function repeatsEmail(password: string, email: string): boolean {
  const local = (email.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
  if (local.length < 4) {
    return false;
  }
  return normalizePassword(password).includes(local);
}

/** 1–3 для полоски из трёх сегментов: длина — единственный рычаг, который важен NIST. */
function strengthScore(password: string): number {
  const length = [...password].length;
  if (length >= 16) {
    return 3;
  }
  if (length >= 12) {
    return 2;
  }
  return 1;
}

export interface PasswordAssessment {
  /** Можно ли отправлять форму с этим паролем как есть. */
  isValid: boolean;
  /** 0–3, управляет полоской силы. */
  score: number;
  /** Почему пароль отклонён, `null` когда проходит. */
  problem: 'short' | 'common' | 'email' | null;
  /** Одна строка под полем или `null`, пока поле пустое. */
  hint: string | null;
}

/**
 * Проверяет пароль так, как нужно форме регистрации: вердикт, оценка силы и
 * короткая причина. Вход намеренно исключён — правило может быть строже того,
 * с которым создавали существующий аккаунт.
 */
export function assessPassword(password: string, email = ''): PasswordAssessment {
  if (password.length === 0) {
    return {
      isValid: false,
      score: 0,
      problem: 'short',
      hint: `Минимум ${MIN_PASSWORD_LENGTH} символов`,
    };
  }

  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH) {
    const missing = MIN_PASSWORD_LENGTH - length;
    return {
      isValid: false,
      score: 0,
      problem: 'short',
      hint: `Ещё ${missing} ${pluralRu(missing, ['символ', 'символа', 'символов'])} до минимума`,
    };
  }

  const score = strengthScore(password);

  if (isCommonPassword(password)) {
    return {
      isValid: false,
      score,
      problem: 'common',
      hint: 'Такой пароль есть в списках утечек — придумай фразу из 3–4 слов',
    };
  }

  if (repeatsEmail(password, email)) {
    return {
      isValid: false,
      score,
      problem: 'email',
      hint: 'Пароль не должен повторять e-mail',
    };
  }

  return {
    isValid: true,
    score,
    problem: null,
    hint:
      score >= 3
        ? 'Надёжный пароль'
        : score === 2
          ? 'Средний — длинная фраза будет надёжнее'
          : 'Слабовато — фраза из нескольких слов надёжнее',
  };
}

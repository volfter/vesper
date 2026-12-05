import { pluralRu } from '@/utils/format';

/**
 * Password rules follow NIST SP 800-63B (#20): a length floor plus a check
 * against well-known leaked passwords. No "one capital letter and one digit"
 * composition rules — they push people to `Password1!` and not to long
 * passphrases.
 */
export const MIN_PASSWORD_LENGTH = 8;

/** Passwords that dominate breach dumps, lower-cased. */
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

/** `P@ss w0rd!` → `pssw0rd`: lower-case, letters and digits only. */
function normalizePassword(password: string): string {
  return password.toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
}

/** `P@ssw0rd!` → `password`: the same after undoing the usual swaps. */
function deLeetPassword(password: string): string {
  return password
    .toLowerCase()
    .replace(/[013457@$!]/g, (char) => LEET[char] ?? char)
    .replace(/[^a-z0-9а-яё]/g, '');
}

/**
 * `true` for a breached password as-is (`password`) and for the usual padding
 * around it (`password123`, `qwerty2026`, `letmein!`, `p@ssw0rd`).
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
  // `aaaaaaaa`, `11111111`: one repeated character.
  return /^(.)\1+$/.test(plain);
}

/** Rejects a password built from the account's own e-mail local part. */
function repeatsEmail(password: string, email: string): boolean {
  const local = (email.split('@')[0] ?? '').toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
  if (local.length < 4) {
    return false;
  }
  return normalizePassword(password).includes(local);
}

/** 1–3 for the three-segment bar: length is the only lever NIST cares about. */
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
  /** May the form submit the password as-is. */
  isValid: boolean;
  /** 0–3, drives the strength bar. */
  score: number;
  /** Why it was rejected, `null` once it passes. */
  problem: 'short' | 'common' | 'email' | null;
  /** One line for under the field, or `null` while the field is empty. */
  hint: string | null;
}

/**
 * Checks a password the way the sign-up form needs it: a verdict, a strength
 * score and a short reason. Sign-in is intentionally exempt — the rule may be
 * stricter than what an existing account was created with.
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
      hint: 'Такой пароль есть в списках утечек — придумайте фразу из 3–4 слов',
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

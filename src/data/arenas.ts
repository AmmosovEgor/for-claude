import type { Element } from './elements';

export interface ArenaDef {
  id: string;
  name: string;
  biome: string;
  element: Element;
  master: { name: string; title: string; look: number; quote: string; defeat: string };
  /** Signature species lines of the master (stage-1 ids; evolved by level). */
  team: string[];
  rules: string[];
  badge: { name: string; icon: string };
}

export const ARENAS: ArenaDef[] = [
  { id: 'a_fire', name: 'Арена Пепельного кратера', biome: 'volcano', element: 'fire',
    master: { name: 'Вулкана', title: 'Мастер Огня', look: 101, quote: 'Посмотрим, выдержишь ли ты жар!', defeat: 'Ха! Твой огонь горит ярче моего.' },
    team: ['ugolek', 'lavitka', 'peplonos'], rules: ['r_frenzy', 'r_glass', 'r_status'], badge: { name: 'Эмблема Пламени', icon: '🔥' } },
  { id: 'a_water', name: 'Арена Приливного грота', biome: 'coast', element: 'water',
    master: { name: 'Марин', title: 'Мастер Воды', look: 202, quote: 'Прилив смоет любые сомнения.', defeat: 'Ты плыл против течения — и победил.' },
    team: ['kapelka', 'galechnik', 'studenets'], rules: ['r_giant', 'r_gravity', 'r_vampire'], badge: { name: 'Эмблема Прилива', icon: '🌊' } },
  { id: 'a_flora', name: 'Арена Шепчущей чащи', biome: 'forest', element: 'flora',
    master: { name: 'Сильван', title: 'Мастер Флоры', look: 303, quote: 'Лес видит всё. И помнит всё.', defeat: 'Лес принял тебя. Иди дальше.' },
    team: ['rostok', 'kolyuchka', 'mohozhuk'], rules: ['r_thorns', 'r_noheal', 'r_giant'], badge: { name: 'Эмблема Листа', icon: '🍃' } },
  { id: 'a_spark', name: 'Арена Грозового пика', biome: 'peaks', element: 'spark',
    master: { name: 'Вольта', title: 'Мастер Искры', look: 404, quote: 'Сто тысяч вольт? Это я так, разминаюсь.', defeat: 'Шокирующе! В хорошем смысле.' },
    team: ['iskrik', 'mohozhuk', 'vetrushka'], rules: ['r_speed', 'r_crit', 'r_status'], badge: { name: 'Эмблема Молнии', icon: '⚡' } },
  { id: 'a_stone', name: 'Арена Гранитного колизея', biome: 'canyon', element: 'stone',
    master: { name: 'Гранит', title: 'Мастер Камня', look: 505, quote: 'Скалы не отступают.', defeat: 'Даже скала трескается. Уважаю.' },
    team: ['kamushek', 'galechnik', 'lavitka'], rules: ['r_gravity', 'r_giant', 'r_thorns'], badge: { name: 'Эмблема Утёса', icon: '🪨' } },
  { id: 'a_frost', name: 'Арена Хрустального ледника', biome: 'glacier', element: 'frost',
    master: { name: 'Снежана', title: 'Мастер Льда', look: 606, quote: 'Холод — это просто честность.', defeat: 'Ты растопил даже моё сердце.' },
    team: ['snezhok', 'studenets', 'tumanchik'], rules: ['r_sudden', 'r_status', 'r_crit'], badge: { name: 'Эмблема Инея', icon: '❄️' } },
  { id: 'a_shadow', name: 'Арена Обители сумрака', biome: 'ruins', element: 'shadow',
    master: { name: 'Ноктюрн', title: 'Мастер Тени', look: 707, quote: 'Ты боишься темноты? Правильно.', defeat: 'Свет нашёл дорогу и сюда.' },
    team: ['tenek', 'peplonos', 'tumanchik'], rules: ['r_vampire', 'r_frenzy', 'r_chaos'], badge: { name: 'Эмблема Сумрака', icon: '🌑' } },
  { id: 'a_gale', name: 'Арена Небесных утёсов', biome: 'cliffs', element: 'gale',
    master: { name: 'Аэлла', title: 'Мастер Ветра', look: 808, quote: 'Попробуй поймать ветер!', defeat: 'Ветер переменился — в твою пользу.' },
    team: ['pushinka', 'vetrushka', 'tumanchik'], rules: ['r_speed', 'r_chaos', 'r_glass'], badge: { name: 'Эмблема Вихря', icon: '🌪️' } },
];

export const CHAMPION = {
  name: 'Аурелий',
  title: 'Чемпион Лиги',
  look: 999,
  quote: 'Я ждал тебя. Покажи, чему научила тебя дорога.',
  defeat: 'Новый Чемпион... Лига в надёжных лапах.',
  biome: 'hall',
};

export const RIVAL = {
  name: 'Рэн',
  look: 1234,
  quotes: [
    'О, это опять ты? Я стал сильнее!',
    'В этот раз я не проиграю!',
    'Мой напарник тренировался день и ночь.',
    'Давай, покажи, на что способен!',
  ],
};

export const MALE_NAMES = ['Лев', 'Тимур', 'Артём', 'Марк', 'Глеб', 'Егор', 'Даня', 'Илья', 'Федя', 'Савва', 'Платон', 'Миша'];
export const FEMALE_NAMES = ['Мира', 'Ева', 'Зоя', 'Ника', 'Соня', 'Вера', 'Аля', 'Кира', 'Лиза', 'Яна', 'Ульяна', 'Рита'];
export const TRAINER_FIRST_NAMES = [...MALE_NAMES, ...FEMALE_NAMES];

export const NPC_TITLES = ['Юный тренер', 'Турист', 'Рыбак', 'Альпинист', 'Путешественник', 'Ветеран', 'Бродяга', 'Учёный', 'Скаут', 'Байкер', 'Скалолаз', 'Фермер'];

/**
 * Trainer-life events between fights. Your trainer is a bot with a life of
 * their own: they get sick, find jobs, meet strangers, argue with you...
 * You (the creature) nudge them toward one of the choices.
 */
import type { Rng } from '../core/rng';
import type { RunState } from '../run/types';

export interface EventApi {
  run: RunState;
  r: Rng;
  T: string;
  C: string;
  /** Gender agreement for the trainer: g('проснулся', 'проснулась'). */
  g(male: string, female: string): string;
  money(n: number): void;
  heal(frac: number): void;
  hurt(frac: number): void;
  xp(n: number): void;
  item(min?: 'common' | 'rare' | 'epic'): void;
  itemId(id: string): void;
  effect(id: string, fights: number): void;
  bond(n: number): void;
  days(n: number): void;
  potion(n: number, kind?: 'potions' | 'superPotions' | 'tonics'): void;
  ally(line: string, fights: number): void;
  weather(id: string): void;
  fight(line: string, count: number): void;
  learnMove(): void;
  addTrait(id: string): void;
  /** Probability helper that includes the trainer's event luck. */
  lucky(p: number): boolean;
  has(trait: string): boolean;
}

export interface EventChoice {
  label: string;
  hint?: string;
  req?: (run: RunState) => boolean;
  reqText?: string;
  act: (a: EventApi) => string;
}

export interface GameEvent {
  id: string;
  title: string;
  icon: string;
  text: (a: EventApi) => string;
  choices: EventChoice[];
  weight?: number;
  cond?: (run: RunState) => boolean;
  repeatable?: boolean;
}

const money = (n: number) => (run: RunState) => run.trainer.money >= n;

export const EVENTS: GameEvent[] = [
  {
    id: 'cold', title: 'Простуда', icon: '🤒',
    text: (a) => `${a.T} ${a.g('проснулся', 'проснулась')} с заложенным носом и температурой. «Ерунда, — хрипит ${a.T}, — пойдём дальше».`,
    choices: [
      { label: 'Уговорить отлежаться (2 дня)', hint: 'Время, полное лечение, +узы', act: (a) => { a.days(2); a.heal(1); a.bond(6); return `${a.T} два дня ${a.g('пил', 'пила')} чай с мёдом, а ты грел ${a.g('ему', 'ей')} ноги. Оба отдохнули.`; } },
      { label: 'Идти дальше через силу', hint: 'Проклятие «Простуда» на 3 боя', act: (a) => { a.effect('cu_sick', 3); return `${a.T} чихает на каждом шагу. Зелья ${a.g('он', 'она')} теперь путает и проливает.`; } },
    ],
  },
  {
    id: 'festival', title: 'Праздник урожая', icon: '🎉',
    text: (a) => `В деревне гуляния: музыка, сладости, конкурсы. ${a.T} с тоской смотрит на ярмарку.`,
    choices: [
      { label: 'Повеселиться (30 монет)', hint: 'Благословение на 3 боя', req: money(30), reqText: 'Нужно 30 монет', act: (a) => { a.money(-30); a.effect('bl_festive', 3); a.bond(5); return `${a.T} ${a.g('катался', 'каталась')} на карусели, а ты объелся леденцов. Настроение — на высоте!`; } },
      { label: 'Участвовать в конкурсе силы', hint: 'Шанс выиграть приз', act: (a) => { if (a.lucky(0.5)) { a.money(80); a.xp(40); return `${a.C} перетянул канат у быка! Приз — 80 монет.`; } a.hurt(0.1); return `Канат оказался сильнее. ${a.C} шлёпнулся в лужу, все смеются.`; } },
      { label: 'Пройти мимо', act: (a) => `${a.T} вздыхает, но ускоряет шаг. Турнир важнее.` },
    ],
  },
  {
    id: 'job', title: 'Подработка в порту', icon: '⚓',
    text: (a) => `Деньги на исходе. Портовый бригадир ищет помощников: «Плачу честно, а вот силач-питомец мне бы очень пригодился».`,
    choices: [
      { label: 'Таскать ящики вместе (2 дня)', hint: '+монеты, +защита', act: (a) => { a.days(2); a.money(90); a.run.creature.training.train_def = (a.run.creature.training.train_def ?? 0) + 1; return `Два дня тяжёлой работы. ${a.T} ${a.g('заработал', 'заработала')} 90 монет, а ${a.C} окреп.`; } },
      { label: 'Пусть тренер работает один (1 день)', hint: '+монеты', act: (a) => { a.days(1); a.money(45); a.bond(-2); return `${a.T} ${a.g('вернулся уставшим', 'вернулась уставшей')}, но с деньгами. Ты скучал.`; } },
    ],
  },
  {
    id: 'wallet', title: 'Чужой кошелёк', icon: '👛',
    text: (a) => `На дороге лежит толстый кошелёк. ${a.T} поднимает его и задумчиво взвешивает в руке.`,
    choices: [
      { label: 'Подтолкнуть вернуть владельцу', hint: '+узы, может быть награда', act: (a) => { a.bond(8); if (a.lucky(0.5)) { a.item('rare'); return 'Владелец — коллекционер артефактов. В благодарность он дарит редкий предмет!'; } a.effect('bl_blessed', 2); return 'Старушка-владелица благословляет вас обоих.'; } },
      { label: 'Оставить себе', hint: '+монеты, −узы', act: (a) => { a.money(110); a.bond(-6); if (!a.lucky(0.6)) { a.effect('cu_jinx', 3); return `Деньги есть, но ${a.T} весь день оглядывается. На душе нехорошо (сглаз).`; } return 'Деньги есть. Но тренер больше не смотрит тебе в глаза.'; } },
    ],
  },
  {
    id: 'old_master', title: 'Старый мастер', icon: '🧓',
    text: (a) => `Седой тренер на лавочке давно наблюдает за ${a.C}. «Хорош зверь. Могу кое-чему научить… не бесплатно».`,
    choices: [
      { label: 'Урок приёма (60 монет)', hint: 'Выучить новый приём', req: money(60), reqText: 'Нужно 60 монет', act: (a) => { a.money(-60); a.learnMove(); return 'Мастер показал старый, но действенный приём.'; } },
      { label: 'Послушать истории', hint: '+опыт, +узы', act: (a) => { a.xp(60); a.bond(4); return 'Истории о Лигах прошлого вдохновили вас обоих.'; } },
    ],
  },
  {
    id: 'storm_road', title: 'Гроза в пути', icon: '⛈️',
    text: (a) => `Небо почернело, гремит гром. ${a.T} оглядывается в поисках укрытия.`,
    choices: [
      { label: 'Переждать в пещере (1 день)', hint: 'Отдых', act: (a) => { a.days(1); a.heal(0.4); return 'Вы переждали грозу у костра. Гром убаюкивает.'; } },
      { label: 'Идти сквозь бурю', hint: 'Риск: бой. Награда: «Заряжен»', act: (a) => { a.effect('bl_charged', 3); a.weather('w_storm'); a.fight('iskrik', 2); return 'Молнии бьют вокруг, а из темноты выскакивают искрящиеся существа!'; } },
    ],
  },
  {
    id: 'letter', title: 'Письмо из дома', icon: '✉️', repeatable: true,
    text: (a) => `Почтовая птица приносит письмо от мамы тренера: «Кушай хорошо, береги питомца. Посылаю немного денег и вкусностей».`,
    choices: [
      { label: 'Открыть посылку', act: (a) => { a.money(40); a.potion(1); a.bond(3); return 'Внутри 40 монет, зелье и пирожки. ${C} съел пирожки.'.replace('${C}', a.C); } },
    ],
  },
  {
    id: 'merchant', title: 'Таинственный торговец', icon: '🧙',
    text: () => 'Человек в капюшоне раскрывает плащ, увешанный странными амулетами. «Сила, — шепчет он, — за смешную цену. Ну, почти смешную».',
    choices: [
      { label: 'Взять проклятый артефакт (бесплатно)', hint: 'Мощный, но с подвохом', act: (a) => { const id = a.r.pick(['i_cursed_blade', 'i_blood_pact', 'i_chaos_die', 'i_heavy_crown'].filter((x) => !a.run.creature.items.includes(x))) ?? 'i_chaos_die'; a.itemId(id); return 'Предмет жжёт лапы. Но сила… сила настоящая.'; } },
      { label: 'Купить загадочный свёрток (70)', hint: 'Случайный эпический или ничего', req: money(70), reqText: 'Нужно 70 монет', act: (a) => { a.money(-70); if (a.lucky(0.6)) { a.item('epic'); return 'В свёртке — настоящая драгоценность!'; } return 'В свёртке… камень. Обычный камень. Торговец исчез.'; } },
      { label: 'Уйти', act: () => 'Торговец растворяется в тумане.' },
    ],
  },
  {
    id: 'night_forest', title: 'Шорох в ночи', icon: '🌲',
    text: (a) => `Ночью у костра что-то шуршит в кустах. ${a.T} хватает фонарик.`,
    choices: [
      { label: 'Проверить', hint: 'Добыча или засада', act: (a) => { if (a.lucky(0.5)) { a.item(); return 'Это всего лишь Ветрушка, которая притащила блестяшку и оставила вам.'; } a.fight('tenek', 2); return 'Из темноты вылетают тени!'; } },
      { label: 'Затушить костёр и спать', hint: 'Немного отдыха', act: (a) => { a.heal(0.25); return 'Вы прижались друг к другу и уснули.'; } },
    ],
  },
  {
    id: 'injured', title: 'Раненый зверёк', icon: '🩹',
    text: (a) => `У обочины дрожит раненый дикий зверёк. ${a.T} присаживается рядом.`,
    choices: [
      { label: 'Отдать зелье', hint: '−1 зелье, союзник на 2 боя', req: (r) => r.trainer.potions > 0, reqText: 'Нет зелий', act: (a) => { a.potion(-1); const line = a.r.pick(['vetrushka', 'kolyuchka', 'mohozhuk', 'galechnik', 'tumanchik', 'peplonos']); a.ally(line, 2); a.bond(6); return 'Зверёк поправился и решил идти с вами. Он поможет в бою!'; } },
      { label: 'Перевязать как получится', hint: '+узы', act: (a) => { a.bond(4); return 'Повязка из рукава тренера. Зверёк лизнул руку и убежал.'; } },
    ],
  },
  {
    id: 'hot_springs', title: 'Горячие источники', icon: '♨️',
    text: () => 'В горах нашлись горячие источники. Пар, тишина и никакой Лиги.',
    choices: [
      { label: 'Отмокать весь день (1 день)', hint: 'Полное лечение, «Выспался»', act: (a) => { a.days(1); a.heal(1); a.effect('bl_rested', 2); return 'Вы вышли из воды другими существами. Ну, почти.'; } },
    ],
  },
  {
    id: 'bridge', title: 'Сломанный мост', icon: '🌉',
    text: (a) => `Мост через реку обрушился. Обход займёт пару дней. ${a.T} смотрит на бурную воду.`,
    choices: [
      { label: 'В обход (2 дня)', act: (a) => { a.days(2); a.heal(0.2); return 'Долгая, но спокойная дорога.'; } },
      { label: 'Переплыть', hint: 'Водные — легко, остальные — риск', act: (a) => { if (a.run.creature.speciesId && ['kapelka', 'volnorez', 'tsunamor'].includes(a.run.creature.speciesId)) { a.bond(5); return `${a.C} перевёз тренера на спине. Вот это напарник!`; } if (a.lucky(0.55)) return 'Мокрые, но целые!'; a.hurt(0.25); a.money(-20); return 'Течение потрепало вас, и часть монет утонула.'; } },
    ],
  },
  {
    id: 'fortune', title: 'Гадалка', icon: '🔮',
    text: () => '«Позолоти ручку, милый, всю правду скажу». Шатёр гадалки пахнет травами.',
    choices: [
      { label: 'Погадать (25 монет)', req: money(25), reqText: 'Нужно 25 монет', act: (a) => { a.money(-25); if (a.lucky(0.6)) { const b = a.r.pick(['bl_lucky', 'bl_inspired', 'bl_blessed', 'bl_wellfed']); a.effect(b, 3); return 'Карты легли удачно. Вы чувствуете прилив сил.'; } a.effect(a.r.pick(['cu_doubt', 'cu_jinx']), 2); return 'Карты легли плохо. «Берегитесь», — шепчет гадалка.'; } },
      { label: 'Не верить в чепуху', act: () => 'Тренер фыркает и идёт дальше.' },
    ],
  },
  {
    id: 'campfire', title: 'Ночь у костра', icon: '🔥',
    text: (a) => `Звёзды, треск костра. ${a.T} рассказывает, почему ${a.g('решил', 'решила')} стать тренером.`,
    choices: [
      { label: 'Слушать и греться', hint: '+узы', act: (a) => { a.bond(10); a.heal(0.15); return 'Теперь ты понимаешь тренера чуть лучше. Связь крепнет.'; } },
      { label: 'Помочь найти новую цель', hint: 'Тренер меняется', act: (a) => { const all = ['tt_caring', 'tt_tactician', 'tt_cautious', 'tt_hothead', 'tt_lucky', 'tt_thrifty', 'tt_charming', 'tt_scholar', 'tt_athlete', 'tt_nightowl', 'tt_gambler']; const opts = all.filter((t) => !a.has(t)); a.addTrait(a.r.pick(opts)); a.bond(3); return 'К утру тренер проснулся с новым взглядом на жизнь.'; } },
    ],
  },
  {
    id: 'thief', title: 'Воришка', icon: '🦝',
    text: () => 'Ловкая тень выхватывает у тренера рюкзак и бросается наутёк!',
    choices: [
      { label: 'Догнать!', hint: 'Бой с дикими', act: (a) => { a.fight(a.r.pick(['peplonos', 'vetrushka']), 2); a.money(30); return 'Вор бросил рюкзак, но его дружки решили драться!'; } },
      { label: 'Отпустить', hint: '−монеты', act: (a) => { a.money(-Math.min(a.run.trainer.money, 40)); a.bond(2); return 'Пропали 40 монет. Зато все целы.'; } },
    ],
  },
  {
    id: 'kid', title: 'Юный фанат', icon: '🧒',
    text: (a) => `Мальчишка с горящими глазами: «Это же ${a.C}! Можно погладить? А автограф?»`,
    choices: [
      { label: 'Дать погладить', hint: '+узы', act: (a) => { a.bond(5); return 'Мальчик счастлив. Ты тоже немного.'; } },
      { label: 'Показать трюк', hint: '+опыт', act: (a) => { a.xp(50); return `${a.C} показал свой лучший приём. Толпа аплодирует!`; } },
    ],
  },
  {
    id: 'strange_stone', title: 'Странный камень', icon: '💠',
    text: (a) => `${a.C} нашёл пульсирующий кристалл. Он тёплый и словно зовёт прикоснуться.`,
    choices: [
      { label: 'Прикоснуться', hint: 'Мутация: сила или беда', act: (a) => { if (a.lucky(0.6)) { const id = a.r.pick(['t_affinity', 't_area', 't_precise', 't_regen']); a.addTrait(id); return 'Кристалл растворился в шерсти. Ты чувствуешь новую силу!'; } a.hurt(0.3); return 'Удар током! Кристалл рассыпался в пыль.'; } },
      { label: 'Продать', hint: '+монеты', act: (a) => { a.money(70); return 'Скупщик дал за кристалл 70 монет.'; } },
    ],
  },
  {
    id: 'hungry', title: 'Пустой желудок', icon: '🍽️',
    cond: (r) => r.trainer.money < 40,
    text: (a) => `Денег почти нет. ${a.T} ${a.g('отдал', 'отдала')} тебе последний бутерброд и смотрит, как ты ешь.`,
    choices: [
      { label: 'Поделиться', hint: '+узы, но голод', act: (a) => { a.bond(10); a.effect('cu_hungry', 2); return 'Вы разделили бутерброд пополам. Мало, но вместе.'; } },
      { label: 'Съесть целиком', hint: 'Лечение, −узы', act: (a) => { a.heal(0.3); a.bond(-5); return 'Вкусно. Тренер грустно улыбается.'; } },
    ],
  },
  {
    id: 'training_camp', title: 'Тренировочный лагерь', icon: '🏕️',
    text: () => 'Объявление: «Интенсивная тренировка у бывшего мастера арены. 3 дня. Результат гарантирован!»',
    choices: [
      { label: 'Записаться (80 монет, 3 дня)', hint: 'Много опыта', req: money(80), reqText: 'Нужно 80 монет', act: (a) => { a.money(-80); a.days(3); a.xp(220); return 'Изнурительно, но эффективно!'; } },
      { label: 'Тренироваться самим (1 день)', hint: 'Немного опыта', act: (a) => { a.days(1); a.xp(70); a.hurt(0.1); return 'Пара синяков, зато прогресс.'; } },
    ],
  },
  {
    id: 'argument', title: 'Ссора', icon: '😤',
    text: (a) => `${a.T} ${a.g('отругал', 'отругала')} тебя за проигранный спарринг. Ты обиделся и отвернулся.`,
    choices: [
      { label: 'Помириться первым', hint: '+узы', act: (a) => { a.bond(7); return 'Тренер обнял тебя. Обиды как не бывало.'; } },
      { label: 'Дуться до вечера', hint: 'Ярость в следующем бою', act: (a) => { a.bond(-4); a.effect('bl_inspired', 1); return 'Злость — тоже топливо. Следующий бой ты проведёшь на взводе.'; } },
    ],
  },
  {
    id: 'scandal', title: 'Новости Лиги', icon: '📰', repeatable: true,
    text: () => 'Газета кричит: «Скандал в Лиге! Правила ближайшей арены изменены в последний момент!»',
    choices: [
      { label: 'Прочитать внимательно', act: (a) => { const rules = ['r_speed', 'r_glass', 'r_gravity', 'r_vampire', 'r_giant', 'r_crit', 'r_status', 'r_thorns']; const cur = a.run.arenaRules[a.run.arenaIndex]; const nr = a.r.pick(rules.filter((x) => x !== cur)); if (a.run.arenaIndex < a.run.arenaRules.length) a.run.arenaRules[a.run.arenaIndex] = nr; return 'Новое правило уже в силе. Посмотри на карту арены.'; } },
    ],
  },
  {
    id: 'rival_meet', title: 'Встреча с соперником', icon: '😏',
    text: (a) => `У придорожного кафе сидит Рэн. «${a.T}! Слышал, ты ещё в турнире? Удивительно».`,
    choices: [
      { label: 'Спарринг', hint: 'Бой, но опыт и уважение', act: (a) => { a.fight(a.run.rival.speciesLine, 1); a.bond(3); return 'Рэн выпускает своего напарника. Дружеский бой… почти.'; } },
      { label: 'Поболтать', hint: '+опыт', act: (a) => { a.xp(40); return 'Рэн рассказал пару секретов о мастерах арен.'; } },
    ],
  },
  {
    id: 'lost_trainer', title: 'Потерявшийся турист', icon: '🧭',
    text: () => 'Растерянный турист с огромной картой: «Простите, где тут Пепельный кратер? Я третий день хожу кругами».',
    choices: [
      { label: 'Проводить (1 день)', hint: 'Награда', act: (a) => { a.days(1); a.money(50); a.potion(1, 'tonics'); return 'Турист щедро отблагодарил: 50 монет и тоник.'; } },
      { label: 'Показать направление', act: (a) => { a.bond(1); return 'Турист уходит в другую сторону. Ну, вы старались.'; } },
    ],
  },
  {
    id: 'blacksmith', title: 'Мастерская амулетов', icon: '⚒️',
    cond: (r) => r.creature.items.length > 0,
    text: () => 'Кузнец предлагает переплавить один ваш предмет во что-то новое. Риск есть, но обычно выходит лучше.',
    choices: [
      { label: 'Переплавить случайный предмет', hint: 'Предмет → случайный редкий+', act: (a) => { const items = a.run.creature.items; const idx = a.r.int(0, items.length - 1); items.splice(idx, 1); a.item('rare'); return 'Из горна выходит нечто новое!'; } },
      { label: 'Отказаться', act: () => 'Кузнец пожимает плечами.' },
    ],
  },
];

export function getEvent(id: string): GameEvent {
  const e = EVENTS.find((x) => x.id === id);
  if (!e) throw new Error(`Unknown event ${id}`);
  return e;
}

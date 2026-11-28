import type { Element } from './elements';

export type Archetype = 'ranged' | 'melee' | 'skirmisher' | 'bruiser';

export interface CreatureArt {
  body: 'round' | 'egg' | 'beast' | 'blocky' | 'bird' | 'blob' | 'serpent';
  c1: string;
  c2: string;
  c3: string;
  ears?: 'pointy' | 'round' | 'long' | 'leaf' | 'horns' | 'fin' | 'crystal' | 'tuft' | 'antenna' | 'none';
  tail?: 'flame' | 'leaf' | 'fin' | 'bolt' | 'rock' | 'fluffy' | 'wisp' | 'feather' | 'icicle' | 'stinger' | 'none';
  eyes?: 'cute' | 'fierce' | 'glow' | 'sleepy';
  wings?: 'feather' | 'bat' | 'leaf' | 'crystal' | 'none';
  pattern?: 'spots' | 'stripes' | 'none';
  spikes?: number;
  mouth?: 'smile' | 'fangs' | 'beak' | 'none';
  aura?: boolean;
  /** Extra decoration on the head */
  crest?: 'flame' | 'leaf' | 'gem' | 'bolt' | 'snow' | 'none';
}

export interface SpeciesDef {
  id: string;
  name: string;
  elements: Element[];
  stage: 1 | 2 | 3;
  line: string;
  evolvesTo?: string;
  evolveLevel?: number;
  base: { hp: number; atk: number; def: number; spd: number };
  basic: string;
  /** Moves the species knows when created at level `startLevel`. */
  startMoves: string[];
  archetype: Archetype;
  radius: number;
  art: CreatureArt;
  starter?: boolean;
  legendary?: boolean;
  desc: string;
}

type S = Omit<SpeciesDef, 'line'> & { line?: string };

const LIST: S[] = [
  // ======== STARTER LINES (3 stages) ========
  // Fire
  { id: 'ugolek', name: 'Уголёк', elements: ['fire'], stage: 1, evolvesTo: 'zharohvost', evolveLevel: 14, starter: true,
    base: { hp: 44, atk: 56, def: 40, spd: 62 }, basic: 'ember', startMoves: ['flame_dash'], archetype: 'skirmisher', radius: 17,
    art: { body: 'beast', c1: '#ff7a3d', c2: '#ffd9a0', c3: '#ffdf3d', ears: 'pointy', tail: 'flame', eyes: 'cute', mouth: 'smile' },
    desc: 'Огненный щенок-ящерка. Хвост горит тем ярче, чем он счастливее.' },
  { id: 'zharohvost', name: 'Жарохвост', elements: ['fire'], stage: 2, evolvesTo: 'pirodraks', evolveLevel: 28,
    base: { hp: 58, atk: 72, def: 52, spd: 72 }, basic: 'ember', startMoves: ['flame_dash', 'fireball'], archetype: 'skirmisher', radius: 21,
    art: { body: 'beast', c1: '#f45d22', c2: '#ffd08a', c3: '#ffe14d', ears: 'pointy', tail: 'flame', eyes: 'fierce', mouth: 'fangs', crest: 'flame', spikes: 2 },
    desc: 'Носится по склонам вулканов, оставляя огненный след.' },
  { id: 'pirodraks', name: 'Пиродракс', elements: ['fire', 'gale'], stage: 3,
    base: { hp: 78, atk: 92, def: 66, spd: 78 }, basic: 'ember', startMoves: ['flame_dash', 'fireball', 'meteor'], archetype: 'skirmisher', radius: 27,
    art: { body: 'beast', c1: '#e8461b', c2: '#ffc56b', c3: '#ffe680', ears: 'horns', tail: 'flame', eyes: 'fierce', mouth: 'fangs', wings: 'bat', crest: 'flame', spikes: 3 },
    desc: 'Огненный дракон. Его крылья раскаляют воздух вокруг.' },
  // Water
  { id: 'kapelka', name: 'Капелька', elements: ['water'], stage: 1, evolvesTo: 'volnorez', evolveLevel: 14, starter: true,
    base: { hp: 52, atk: 48, def: 52, spd: 50 }, basic: 'bubble', startMoves: ['water_jet'], archetype: 'ranged', radius: 17,
    art: { body: 'round', c1: '#3d9cff', c2: '#c7ecff', c3: '#1f5fcc', ears: 'fin', tail: 'fin', eyes: 'cute', mouth: 'smile', pattern: 'spots' },
    desc: 'Круглый водяной малыш. Обожает дождь и лужи.' },
  { id: 'volnorez', name: 'Волнорез', elements: ['water'], stage: 2, evolvesTo: 'tsunamor', evolveLevel: 28,
    base: { hp: 68, atk: 62, def: 68, spd: 54 }, basic: 'bubble', startMoves: ['water_jet', 'tidal_wave'], archetype: 'ranged', radius: 22,
    art: { body: 'beast', c1: '#2f86f0', c2: '#bfe6ff', c3: '#174fa8', ears: 'fin', tail: 'fin', eyes: 'fierce', mouth: 'smile', spikes: 3, pattern: 'stripes' },
    desc: 'Рассекает волны, как нож. Стая волнорезов останавливает шторм.' },
  { id: 'tsunamor', name: 'Цунамор', elements: ['water', 'stone'], stage: 3,
    base: { hp: 92, atk: 78, def: 86, spd: 56 }, basic: 'bubble', startMoves: ['water_jet', 'tidal_wave', 'tsunami'], archetype: 'bruiser', radius: 28,
    art: { body: 'blocky', c1: '#1f6fd6', c2: '#a8dcff', c3: '#0d3c80', ears: 'fin', tail: 'fin', eyes: 'fierce', mouth: 'fangs', spikes: 4, pattern: 'stripes' },
    desc: 'Живая крепость из воды и раковин. Поднимает волны одним рыком.' },
  // Flora
  { id: 'rostok', name: 'Росток', elements: ['flora'], stage: 1, evolvesTo: 'kolyuchelist', evolveLevel: 14, starter: true,
    base: { hp: 64, atk: 58, def: 62, spd: 54 }, basic: 'vine_whip', startMoves: ['razor_leaf'], archetype: 'bruiser', radius: 17,
    art: { body: 'egg', c1: '#5ccf5a', c2: '#eaf8b8', c3: '#2f8f3a', ears: 'leaf', tail: 'leaf', eyes: 'cute', mouth: 'smile', crest: 'leaf' },
    desc: 'Из макушки растёт листок. В солнечный день сам себя лечит.' },
  { id: 'kolyuchelist', name: 'Колючелист', elements: ['flora'], stage: 2, evolvesTo: 'drevolom', evolveLevel: 28,
    base: { hp: 80, atk: 74, def: 76, spd: 58 }, basic: 'vine_whip', startMoves: ['razor_leaf', 'entangle'], archetype: 'bruiser', radius: 22,
    art: { body: 'beast', c1: '#46b84a', c2: '#dff5a5', c3: '#22702c', ears: 'leaf', tail: 'leaf', eyes: 'fierce', mouth: 'smile', spikes: 4, crest: 'leaf' },
    desc: 'Спина покрыта колючими листьями. Подкрадывается сквозь заросли.' },
  { id: 'drevolom', name: 'Древолом', elements: ['flora', 'stone'], stage: 3,
    base: { hp: 100, atk: 88, def: 92, spd: 54 }, basic: 'vine_whip', startMoves: ['razor_leaf', 'entangle', 'world_roots'], archetype: 'bruiser', radius: 29,
    art: { body: 'blocky', c1: '#3a9c3f', c2: '#c9e88a', c3: '#6b4a2a', ears: 'horns', tail: 'leaf', eyes: 'fierce', mouth: 'fangs', spikes: 5, crest: 'leaf' },
    desc: 'Древний страж леса. На его спине растёт настоящее дерево.' },
  // Spark
  { id: 'iskrik', name: 'Искрик', elements: ['spark'], stage: 1, evolvesTo: 'voltyash', evolveLevel: 14, starter: true,
    base: { hp: 40, atk: 58, def: 36, spd: 68 }, basic: 'zap', startMoves: ['volt_dash'], archetype: 'ranged', radius: 16,
    art: { body: 'round', c1: '#ffd93d', c2: '#fff6c2', c3: '#3a3a52', ears: 'antenna', tail: 'bolt', eyes: 'cute', mouth: 'smile', pattern: 'stripes' },
    desc: 'Пушистый электрический шарик. Трещит, когда волнуется.' },
  { id: 'voltyash', name: 'Вольтяш', elements: ['spark'], stage: 2, evolvesTo: 'gromoboy', evolveLevel: 28,
    base: { hp: 54, atk: 76, def: 48, spd: 80 }, basic: 'zap', startMoves: ['volt_dash', 'thunderbolt'], archetype: 'ranged', radius: 20,
    art: { body: 'beast', c1: '#ffcf1f', c2: '#fff2a8', c3: '#3a3a52', ears: 'antenna', tail: 'bolt', eyes: 'fierce', mouth: 'smile', pattern: 'stripes', crest: 'bolt' },
    desc: 'Бегает так быстро, что успевает обогнать собственный гром.' },
  { id: 'gromoboy', name: 'Громобой', elements: ['spark', 'stone'], stage: 3,
    base: { hp: 70, atk: 98, def: 60, spd: 88 }, basic: 'zap', startMoves: ['volt_dash', 'thunderbolt', 'thunderstorm'], archetype: 'ranged', radius: 26,
    art: { body: 'beast', c1: '#f5b800', c2: '#fff0a0', c3: '#2a2a3e', ears: 'horns', tail: 'bolt', eyes: 'glow', mouth: 'fangs', pattern: 'stripes', crest: 'bolt', spikes: 3 },
    desc: 'Грозовой зверь. Где он проходит, начинается гроза.' },
  // Stone
  { id: 'kamushek', name: 'Камушек', elements: ['stone'], stage: 1, evolvesTo: 'valunor', evolveLevel: 14, starter: true,
    base: { hp: 58, atk: 56, def: 66, spd: 38 }, basic: 'rock_smash', startMoves: ['rock_throw'], archetype: 'melee', radius: 18,
    art: { body: 'blocky', c1: '#a78b6a', c2: '#d9c7a8', c3: '#6b5640', ears: 'round', tail: 'rock', eyes: 'sleepy', mouth: 'smile', pattern: 'spots' },
    desc: 'Сонный булыжник с лапками. Вечно где-то спит.' },
  { id: 'valunor', name: 'Валунор', elements: ['stone'], stage: 2, evolvesTo: 'gorolom', evolveLevel: 28,
    base: { hp: 78, atk: 72, def: 88, spd: 38 }, basic: 'rock_smash', startMoves: ['rock_throw', 'harden'], archetype: 'melee', radius: 23,
    art: { body: 'blocky', c1: '#957a5a', c2: '#cdb894', c3: '#5a4632', ears: 'horns', tail: 'rock', eyes: 'fierce', mouth: 'fangs', spikes: 3, pattern: 'spots' },
    desc: 'Скатывается с гор, как лавина, и не замечает преград.' },
  { id: 'gorolom', name: 'Горолом', elements: ['stone', 'fire'], stage: 3,
    base: { hp: 104, atk: 90, def: 112, spd: 40 }, basic: 'rock_smash', startMoves: ['rock_throw', 'harden', 'stone_edge'], archetype: 'melee', radius: 30,
    art: { body: 'blocky', c1: '#7f6448', c2: '#c4a77c', c3: '#ff7a3d', ears: 'horns', tail: 'rock', eyes: 'glow', mouth: 'fangs', spikes: 5, crest: 'gem' },
    desc: 'Внутри него течёт магма. Говорят, он и есть маленькая гора.' },
  // Frost
  { id: 'snezhok', name: 'Снежок', elements: ['frost'], stage: 1, evolvesTo: 'ineevik', evolveLevel: 14, starter: true,
    base: { hp: 46, atk: 54, def: 46, spd: 54 }, basic: 'ice_shard', startMoves: ['frost_breath'], archetype: 'ranged', radius: 17,
    art: { body: 'round', c1: '#bdefff', c2: '#ffffff', c3: '#4fb6e0', ears: 'round', tail: 'fluffy', eyes: 'cute', mouth: 'smile', crest: 'snow' },
    desc: 'Пушистый снежный комочек. Чихает инеем.' },
  { id: 'ineevik', name: 'Инеевик', elements: ['frost'], stage: 2, evolvesTo: 'ledniksar', evolveLevel: 28,
    base: { hp: 60, atk: 70, def: 60, spd: 62 }, basic: 'ice_shard', startMoves: ['frost_breath', 'icicle_spear'], archetype: 'ranged', radius: 21,
    art: { body: 'beast', c1: '#9ae8ff', c2: '#ffffff', c3: '#3a9fd0', ears: 'crystal', tail: 'icicle', eyes: 'fierce', mouth: 'smile', spikes: 3, crest: 'snow' },
    desc: 'Изящный зверь из инея. Его шаги замораживают траву.' },
  { id: 'ledniksar', name: 'Ледниксар', elements: ['frost', 'shadow'], stage: 3,
    base: { hp: 80, atk: 90, def: 78, spd: 66 }, basic: 'ice_shard', startMoves: ['frost_breath', 'icicle_spear', 'absolute_zero'], archetype: 'ranged', radius: 27,
    art: { body: 'beast', c1: '#7fd3f5', c2: '#eefbff', c3: '#5b3fa8', ears: 'crystal', tail: 'icicle', eyes: 'glow', mouth: 'fangs', spikes: 5, wings: 'crystal', crest: 'gem' },
    desc: 'Повелитель полярной ночи. Его дыхание останавливает время.' },
  // Shadow
  { id: 'tenek', name: 'Тенёк', elements: ['shadow'], stage: 1, evolvesTo: 'sumrachnik', evolveLevel: 14, starter: true,
    base: { hp: 50, atk: 62, def: 46, spd: 68 }, basic: 'shadow_claw', startMoves: ['shadow_step'], archetype: 'skirmisher', radius: 16,
    art: { body: 'egg', c1: '#7b4dd6', c2: '#c9b3ff', c3: '#ffe14d', ears: 'long', tail: 'wisp', eyes: 'glow', mouth: 'fangs' },
    desc: 'Живёт в чужих тенях и тихо хихикает по ночам.' },
  { id: 'sumrachnik', name: 'Сумрачник', elements: ['shadow'], stage: 2, evolvesTo: 'mrakoten', evolveLevel: 28,
    base: { hp: 64, atk: 80, def: 58, spd: 80 }, basic: 'shadow_claw', startMoves: ['shadow_step', 'shadow_ball'], archetype: 'skirmisher', radius: 21,
    art: { body: 'beast', c1: '#6a3ec4', c2: '#b9a0f5', c3: '#ffe14d', ears: 'long', tail: 'wisp', eyes: 'glow', mouth: 'fangs', spikes: 2 },
    desc: 'Охотник сумерек. Исчезает, стоит лишь моргнуть.' },
  { id: 'mrakoten', name: 'Мракотень', elements: ['shadow', 'frost'], stage: 3,
    base: { hp: 80, atk: 102, def: 70, spd: 88 }, basic: 'shadow_claw', startMoves: ['shadow_step', 'shadow_ball', 'shadow_storm'], archetype: 'skirmisher', radius: 26,
    art: { body: 'beast', c1: '#4f2a9e', c2: '#a58be8', c3: '#9ae8ff', ears: 'horns', tail: 'wisp', eyes: 'glow', mouth: 'fangs', spikes: 4, wings: 'bat', aura: true },
    desc: 'Легенда о нём пугает детей. И взрослых тренеров тоже.' },
  // Gale
  { id: 'pushinka', name: 'Пушинка', elements: ['gale'], stage: 1, evolvesTo: 'vihrekryl', evolveLevel: 14, starter: true,
    base: { hp: 44, atk: 52, def: 42, spd: 70 }, basic: 'air_cutter', startMoves: ['wing_slash'], archetype: 'ranged', radius: 16,
    art: { body: 'bird', c1: '#bff5dd', c2: '#ffffff', c3: '#ffb84d', ears: 'tuft', tail: 'feather', eyes: 'cute', mouth: 'beak', wings: 'feather' },
    desc: 'Лёгкий как пух птенец. Ветер для него — игровая площадка.' },
  { id: 'vihrekryl', name: 'Вихрекрыл', elements: ['gale'], stage: 2, evolvesTo: 'uraganis', evolveLevel: 28,
    base: { hp: 58, atk: 68, def: 54, spd: 84 }, basic: 'air_cutter', startMoves: ['wing_slash', 'tornado'], archetype: 'ranged', radius: 21,
    art: { body: 'bird', c1: '#86e0bb', c2: '#f2fff9', c3: '#ff9f1a', ears: 'tuft', tail: 'feather', eyes: 'fierce', mouth: 'beak', wings: 'feather', crest: 'leaf' },
    desc: 'Закручивает вихри взмахом крыла.' },
  { id: 'uraganis', name: 'Ураганис', elements: ['gale', 'spark'], stage: 3,
    base: { hp: 76, atk: 86, def: 68, spd: 94 }, basic: 'air_cutter', startMoves: ['wing_slash', 'tornado', 'hurricane'], archetype: 'ranged', radius: 26,
    art: { body: 'bird', c1: '#4fbf9a', c2: '#e4fff4', c3: '#ffd93d', ears: 'tuft', tail: 'feather', eyes: 'glow', mouth: 'beak', wings: 'feather', crest: 'bolt', aura: true },
    desc: 'Повелитель бурь. Летит впереди урагана.' },

  // ======== WILD LINES (2 stages) ========
  { id: 'mohozhuk', name: 'Мохожук', elements: ['flora', 'spark'], stage: 1, evolvesTo: 'gromozhuk', evolveLevel: 20,
    base: { hp: 50, atk: 54, def: 58, spd: 46 }, basic: 'vine_whip', startMoves: ['volt_dash'], archetype: 'melee', radius: 17,
    art: { body: 'round', c1: '#6fae3a', c2: '#e0f0a0', c3: '#ffd93d', ears: 'antenna', tail: 'none', eyes: 'cute', mouth: 'none', pattern: 'spots' },
    desc: 'Жук, поросший мхом. Мох искрит в грозу.' },
  { id: 'gromozhuk', name: 'Громожук', elements: ['flora', 'spark'], stage: 2,
    base: { hp: 70, atk: 74, def: 80, spd: 50 }, basic: 'vine_whip', startMoves: ['volt_dash', 'static_field'], archetype: 'melee', radius: 22,
    art: { body: 'blocky', c1: '#4f8f2a', c2: '#d0e890', c3: '#ffcf1f', ears: 'horns', tail: 'none', eyes: 'fierce', mouth: 'none', pattern: 'spots', spikes: 2 },
    desc: 'Рогатый жук-громовержец. Бьёт током при касании.' },
  { id: 'studenets', name: 'Студенец', elements: ['frost', 'water'], stage: 1, evolvesTo: 'ledozhor', evolveLevel: 20,
    base: { hp: 56, atk: 46, def: 50, spd: 40 }, basic: 'bubble', startMoves: ['blizzard'], archetype: 'ranged', radius: 17,
    art: { body: 'blob', c1: '#9fdcf0', c2: '#e8fbff', c3: '#3a8fc0', ears: 'none', tail: 'none', eyes: 'sleepy', mouth: 'smile' },
    desc: 'Холодная желеобразная капля. Липнет к ногам.' },
  { id: 'ledozhor', name: 'Ледожор', elements: ['frost', 'water'], stage: 2,
    base: { hp: 80, atk: 66, def: 72, spd: 44 }, basic: 'ice_shard', startMoves: ['blizzard', 'water_jet'], archetype: 'ranged', radius: 23,
    art: { body: 'blob', c1: '#6fc6e6', c2: '#dff6ff', c3: '#2a6f99', ears: 'crystal', tail: 'none', eyes: 'fierce', mouth: 'fangs', spikes: 3 },
    desc: 'Огромный ледяной слизень. Пожирает айсберги.' },
  { id: 'peplonos', name: 'Пеплонос', elements: ['fire', 'shadow'], stage: 1, evolvesTo: 'zolomrak', evolveLevel: 20,
    base: { hp: 40, atk: 56, def: 36, spd: 72 }, basic: 'ember', startMoves: ['shadow_step'], archetype: 'skirmisher', radius: 15,
    art: { body: 'beast', c1: '#5a4a52', c2: '#c8a8a0', c3: '#ff7a3d', ears: 'round', tail: 'wisp', eyes: 'glow', mouth: 'fangs' },
    desc: 'Мышь, живущая в пепле. Нос тлеет как уголёк.' },
  { id: 'zolomrak', name: 'Золомрак', elements: ['fire', 'shadow'], stage: 2,
    base: { hp: 58, atk: 76, def: 52, spd: 84 }, basic: 'ember', startMoves: ['shadow_step', 'fireball'], archetype: 'skirmisher', radius: 20,
    art: { body: 'beast', c1: '#3f3238', c2: '#b08a80', c3: '#ff5a1f', ears: 'pointy', tail: 'wisp', eyes: 'glow', mouth: 'fangs', wings: 'bat' },
    desc: 'Крылатый сгусток золы. Гасит костры путников.' },
  { id: 'galechnik', name: 'Галечник', elements: ['stone', 'water'], stage: 1, evolvesTo: 'skalokrab', evolveLevel: 20,
    base: { hp: 50, atk: 56, def: 70, spd: 38 }, basic: 'rock_smash', startMoves: ['harden'], archetype: 'bruiser', radius: 17,
    art: { body: 'blocky', c1: '#c08a5a', c2: '#f0d8b8', c3: '#3d9cff', ears: 'antenna', tail: 'none', eyes: 'cute', mouth: 'none', spikes: 2 },
    desc: 'Краб в панцире из гальки. Боком быстрее, чем вперёд.' },
  { id: 'skalokrab', name: 'Скалокраб', elements: ['stone', 'water'], stage: 2,
    base: { hp: 72, atk: 76, def: 94, spd: 40 }, basic: 'rock_smash', startMoves: ['tidal_wave', 'harden'], archetype: 'bruiser', radius: 23,
    art: { body: 'blocky', c1: '#a8703f', c2: '#e8c8a0', c3: '#2f86f0', ears: 'antenna', tail: 'none', eyes: 'fierce', mouth: 'fangs', spikes: 4 },
    desc: 'Его клешни крошат скалы, а панцирь не пробить.' },
  { id: 'tumanchik', name: 'Туманчик', elements: ['shadow', 'gale'], stage: 1, evolvesTo: 'prizrasova', evolveLevel: 20,
    base: { hp: 42, atk: 52, def: 40, spd: 64 }, basic: 'air_cutter', startMoves: ['nightmare'], archetype: 'ranged', radius: 15,
    art: { body: 'blob', c1: '#b0a8d8', c2: '#f0ecff', c3: '#6a3ec4', ears: 'none', tail: 'wisp', eyes: 'glow', mouth: 'none' },
    desc: 'Клочок живого тумана. Ворует шапки.' },
  { id: 'prizrasova', name: 'Призрасова', elements: ['shadow', 'gale'], stage: 2,
    base: { hp: 60, atk: 72, def: 56, spd: 76 }, basic: 'air_cutter', startMoves: ['nightmare', 'shadow_ball'], archetype: 'ranged', radius: 21,
    art: { body: 'bird', c1: '#8a7ab8', c2: '#e8e0ff', c3: '#ffe14d', ears: 'tuft', tail: 'feather', eyes: 'glow', mouth: 'beak', wings: 'feather' },
    desc: 'Призрачная сова. Её уханье слышат только во сне.' },
  { id: 'kolyuchka', name: 'Колючка', elements: ['flora', 'stone'], stage: 1, evolvesTo: 'shipogriv', evolveLevel: 20,
    base: { hp: 52, atk: 50, def: 62, spd: 46 }, basic: 'tackle', startMoves: ['razor_leaf'], archetype: 'melee', radius: 16,
    art: { body: 'round', c1: '#8a9a4a', c2: '#e8e0b0', c3: '#4a5a2a', ears: 'round', tail: 'none', eyes: 'cute', mouth: 'smile', spikes: 6 },
    desc: 'Ёжик с колючками из шипов шиповника.' },
  { id: 'shipogriv', name: 'Шипогрив', elements: ['flora', 'stone'], stage: 2,
    base: { hp: 72, atk: 70, def: 86, spd: 50 }, basic: 'vine_whip', startMoves: ['thorn_field', 'boulder_roll'], archetype: 'melee', radius: 22,
    art: { body: 'beast', c1: '#6f7f3a', c2: '#d8d0a0', c3: '#3a4a1f', ears: 'pointy', tail: 'leaf', eyes: 'fierce', mouth: 'fangs', spikes: 7 },
    desc: 'Грива из шипов. Сворачивается в колючий шар.' },
  { id: 'vetrushka', name: 'Ветрушка', elements: ['gale'], stage: 1, evolvesTo: 'burekryl', evolveLevel: 20,
    base: { hp: 40, atk: 54, def: 40, spd: 72 }, basic: 'air_cutter', startMoves: ['quick_attack'], archetype: 'skirmisher', radius: 14,
    art: { body: 'bird', c1: '#f0c870', c2: '#fff6e0', c3: '#a86a2a', ears: 'none', tail: 'feather', eyes: 'cute', mouth: 'beak', wings: 'feather' },
    desc: 'Болтливая пичуга. Летает стаями и всех дразнит.' },
  { id: 'burekryl', name: 'Бурекрыл', elements: ['gale', 'spark'], stage: 2,
    base: { hp: 58, atk: 74, def: 56, spd: 88 }, basic: 'air_cutter', startMoves: ['wing_slash', 'thunderbolt'], archetype: 'skirmisher', radius: 20,
    art: { body: 'bird', c1: '#e0a040', c2: '#fff0c8', c3: '#ffd93d', ears: 'tuft', tail: 'feather', eyes: 'fierce', mouth: 'beak', wings: 'feather', crest: 'bolt' },
    desc: 'Ястреб грозы. Пикирует быстрее молнии.' },
  { id: 'lavitka', name: 'Лавитка', elements: ['fire', 'stone'], stage: 1, evolvesTo: 'magmopantsir', evolveLevel: 20,
    base: { hp: 58, atk: 48, def: 72, spd: 30 }, basic: 'spit', startMoves: ['lava_pool'], archetype: 'ranged', radius: 17,
    art: { body: 'blob', c1: '#ff8a3d', c2: '#ffd0a0', c3: '#6b4a3a', ears: 'antenna', tail: 'none', eyes: 'sleepy', mouth: 'smile', spikes: 3 },
    desc: 'Улитка с раскалённой раковиной. Медленная, но горячая.' },
  { id: 'magmopantsir', name: 'Магмопанцирь', elements: ['fire', 'stone'], stage: 2,
    base: { hp: 84, atk: 68, def: 98, spd: 32 }, basic: 'ember', startMoves: ['lava_pool', 'rock_throw'], archetype: 'ranged', radius: 24,
    art: { body: 'blob', c1: '#e8601f', c2: '#ffc080', c3: '#4a3028', ears: 'antenna', tail: 'none', eyes: 'fierce', mouth: 'fangs', spikes: 5, crest: 'flame' },
    desc: 'Её панцирь — маленький вулкан. Иногда извергается.' },

  // ======== LEGENDS (champion only) ========
  { id: 'solntsegriv', name: 'Солнцегрив', elements: ['fire', 'gale'], stage: 3, legendary: true,
    base: { hp: 90, atk: 104, def: 80, spd: 90 }, basic: 'ember', startMoves: ['fire_ring', 'tailwind', 'meteor'], archetype: 'skirmisher', radius: 30,
    art: { body: 'beast', c1: '#ffb833', c2: '#fff0c0', c3: '#ff5a1f', ears: 'pointy', tail: 'flame', eyes: 'glow', mouth: 'fangs', crest: 'flame', spikes: 6, aura: true },
    desc: 'Лев с гривой из солнечного пламени. Появляется на рассвете.' },
  { id: 'avroriks', name: 'Аврорикс', elements: ['frost', 'spark'], stage: 3, legendary: true,
    base: { hp: 86, atk: 100, def: 84, spd: 88 }, basic: 'ice_shard', startMoves: ['thunderbolt', 'blizzard', 'absolute_zero'], archetype: 'ranged', radius: 29,
    art: { body: 'bird', c1: '#a0f0ff', c2: '#ffffff', c3: '#c080ff', ears: 'crystal', tail: 'icicle', eyes: 'glow', mouth: 'beak', wings: 'crystal', crest: 'gem', aura: true },
    desc: 'Птица северного сияния. Её перья светятся всеми цветами.' },
  { id: 'umbrakron', name: 'Умбракрон', elements: ['shadow', 'stone'], stage: 3, legendary: true,
    base: { hp: 104, atk: 96, def: 100, spd: 66 }, basic: 'shadow_claw', startMoves: ['nightmare', 'earthquake', 'stone_edge'], archetype: 'melee', radius: 31,
    art: { body: 'blocky', c1: '#3a2a5a', c2: '#8a7ab0', c3: '#ff4d6d', ears: 'horns', tail: 'rock', eyes: 'glow', mouth: 'fangs', spikes: 6, crest: 'gem', aura: true },
    desc: 'Каменный колосс из бездны. Его шаги слышны за сотни вёрст.' },
  { id: 'verdaksis', name: 'Вердаксис', elements: ['flora', 'water'], stage: 3, legendary: true,
    base: { hp: 100, atk: 94, def: 90, spd: 76 }, basic: 'vine_whip', startMoves: ['whirlpool', 'photosynth', 'world_roots'], archetype: 'bruiser', radius: 30,
    art: { body: 'serpent', c1: '#2fbf8a', c2: '#d8ffe8', c3: '#3d9cff', ears: 'fin', tail: 'leaf', eyes: 'glow', mouth: 'fangs', crest: 'leaf', spikes: 5, aura: true },
    desc: 'Змей рек и лесов. Где он плывёт, распускаются цветы.' },
];

function lineOf(s: S, all: S[]): string {
  let cur = s;
  for (;;) {
    const prev = all.find((x) => x.evolvesTo === cur.id);
    if (!prev) return cur.id;
    cur = prev;
  }
}

export const SPECIES: Record<string, SpeciesDef> = Object.fromEntries(
  LIST.map((s) => [s.id, { ...s, line: s.line ?? lineOf(s, LIST) } as SpeciesDef]),
);

export function getSpecies(id: string): SpeciesDef {
  const s = SPECIES[id];
  if (!s) throw new Error(`Unknown species ${id}`);
  return s;
}

export const STARTERS = Object.values(SPECIES).filter((s) => s.starter);
export const LEGENDS = Object.values(SPECIES).filter((s) => s.legendary);

/** Final evolution reachable at the given level (for scaling enemies). */
export function evolveForLevel(speciesId: string, level: number): string {
  let s = getSpecies(speciesId);
  while (s.evolvesTo && s.evolveLevel && level >= s.evolveLevel) s = getSpecies(s.evolvesTo);
  return s.id;
}

/** Stage-1 member of every line for picking random opponents. */
export function lineBases(): SpeciesDef[] {
  return Object.values(SPECIES).filter((s) => s.stage === 1);
}

export function computeBaseStats(s: SpeciesDef, level: number) {
  return {
    maxHp: Math.round(s.base.hp * 3.6 + s.base.hp * level * 0.22 + 30),
    atk: s.base.atk * (0.4 + level * 0.04),
    def: s.base.def * (0.4 + level * 0.04),
    // Melee bodies are a bit faster so they can catch kiting ranged creatures.
    spd: (125 + s.base.spd * 1.15) * (s.archetype === 'melee' ? 1.12 : s.archetype === 'bruiser' || s.archetype === 'skirmisher' ? 1.06 : 1),
  };
}

export function xpToNext(level: number): number {
  return Math.floor(12 + level * level * 1.15);
}

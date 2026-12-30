/**
 * Everything but weights that can be picked, after the workout types of Apple Watch. The names
 * are stored in the sheet, so an existing one must not be renamed.
 */
export const CARDIO_GROUPS = [
  { name: '走路和跑步', types: ['慢跑', '跑步機', '健走', '健行', '爬樓梯'] },
  { name: '單車和器材', types: ['室外自行車', '室內健身車', '橢圓機', '划船機', '爬梯機'] },
  {
    name: '球類',
    types: ['羽球', '桌球', '網球', '匹克球', '籃球', '排球', '足球', '棒壘球', '高爾夫', '保齡球'],
  },
  { name: '水上', types: ['游泳', '水中有氧', '獨木舟和立槳', '衝浪'] },
  {
    name: '課程和伸展',
    types: ['間歇訓練', '有氧舞蹈', '階梯有氧', '跳繩', '拳擊', '武術', '太極拳', '瑜珈', '皮拉提斯', '伸展'],
  },
  { name: '其他', types: ['攀岩', '直排輪', '溜冰', '滑雪', '體感遊戲', '其他'] },
] as const;

export type CardioActivityType = (typeof CARDIO_GROUPS)[number]['types'][number];

const ALL: readonly string[] = CARDIO_GROUPS.flatMap((g) => g.types);
const isCardioType = (name: string): name is CardioActivityType => ALL.includes(name);

/** Offered before anything has been recorded. */
export const COMMON_CARDIO: CardioActivityType[] = [
  '慢跑', '室外自行車', '健走', '羽球', '室內健身車', '橢圓機',
];

/** Too gentle to sweat off weight; 其他 could be anything. */
const LIGHT: readonly string[] = [
  '健走', '高爾夫', '保齡球', '太極拳', '瑜珈', '皮拉提斯', '伸展', '體感遊戲', '其他',
];
export const isSweaty = (type: string) => !LIGHT.includes(type);

/** Other names, e.g. the ones on a watch. Without spaces, 「戶外」 as 室外 and any bike as 自行車. */
const OTHER_NAMES: Partial<Record<CardioActivityType, string[]>> = {
  慢跑: ['室外跑步', '室外慢跑', '跑步', '路跑'],
  跑步機: ['室內跑步', '室內慢跑'],
  健走: ['室外步行', '室內步行', '室外健走', '步行', '走路', '快走', '散步'],
  健行: ['登山', '爬山', '登山健行'],
  爬樓梯: ['樓梯'],
  室外自行車: ['自行車', '騎自行車', '騎車', '室外騎車', '室外騎自行車'],
  室內健身車: ['室內自行車', '室內騎車', '健身車', '飛輪', '飛輪車', '飛輪有氧'],
  橢圓機: ['滑步機', '交叉訓練機'],
  划船機: ['划船', '室內划船', '室內划船機'],
  爬梯機: ['登階機', '樓梯機', '踏步機', '階梯機'],
  羽球: ['羽毛球'],
  桌球: ['乒乓球'],
  棒壘球: ['棒球', '壘球'],
  高爾夫: ['高爾夫球'],
  游泳: ['泳池游泳', '開放水域游泳', '室內游泳', '室外游泳'],
  水中有氧: ['水中健身'],
  獨木舟和立槳: ['獨木舟', '立槳', 'sup', '划槳'],
  間歇訓練: ['高強度間歇訓練', '高強度間歇', 'hiit', '高強度間歇訓練hiit'],
  有氧舞蹈: ['舞蹈', '跳舞', '有氧舞', 'zumba', '尊巴'],
  階梯有氧: ['階梯訓練'],
  拳擊: ['拳擊有氧', '踢拳'],
  太極拳: ['太極'],
  瑜珈: ['瑜伽'],
  伸展: ['拉筋', '柔軟度', '緩和', '緩和運動'],
  攀岩: ['抱石', '攀爬'],
};
const BY_OTHER_NAME = new Map(
  Object.entries(OTHER_NAMES).flatMap(([type, names]) =>
    names.map((name) => [name, type as CardioActivityType] as const),
  ),
);

function known(text: string): CardioActivityType | undefined {
  const name = text
    .replace(/[\s()（）]/g, '')
    .toLowerCase()
    .replace(/戶外/g, '室外')
    .replace(/單車|腳踏車|公路車/g, '自行車');
  return isCardioType(name) ? name : BY_OTHER_NAME.get(name);
}

/**
 * The type a record belongs to. When the sheet says 其他 and the notes start with a type, e.g.
 * 「室外自行車｜…」, that one counts. Names nobody knows stay as written.
 */
export function readCardioType(text: string, notes = ''): CardioActivityType {
  const type = known(text);
  if (type && type !== '其他') return type;
  if (text.trim() && !type) return text.trim() as CardioActivityType;
  return known(notes.split(/[｜|，,、;；\n]/)[0]) ?? '其他';
}

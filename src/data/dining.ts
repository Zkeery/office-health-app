// Only these short category terms may leave the server, never profile text.
export const keywords: Record<string, string> = {
  p1: '豆浆', p2: '粥', p3: '豆浆', p4: '盖饭', p5: '盖饭', p6: '盖饭', p7: '便当',
  p8: '面馆', p9: '炒饭', p10: '拌面', p11: '炒饭',
  d1: '粥', d2: '三明治', d3: '拌面', d4: '小笼包', d15: '酸奶', d16: '豆浆',
  d5: '黄焖鸡', d6: '牛肉面', d7: '便当', d8: '麻辣香锅', d9: '轻食', d17: '咖喱',
  d18: '盖饭', v1: '素食', d10: '酸菜鱼', d11: '素食', d12: '汉堡', d13: '炒饭',
  d14: '面馆', d19: '排骨汤', d20: '川菜',
}
export const SEARCH_RADIUS = 1500
export interface Restaurant {
  id: string
  name: string
  address: string
  cost: number | null
  rating: number | null
}
export interface RestaurantDetail extends Restaurant {
  point: [number, number]
  type: string
}

// AMap keyword search can include unrelated businesses. Use public POI names and
// categories as relevance signals, never as evidence of pricing or ingredients.
const related: Record<string, RegExp> = {
  素食: /素食|素斋|素面|素味|素菜|蔬食|素膳|素包|素馆|素餐|素心|素厨|斋菜|vegan|vegetarian/i,
  拌面: /拌面|面馆|面店|面庄|面条|面食|面家|面坊/,
  牛肉面: /牛肉面|拉面|牛腩面|面馆/,
  面馆: /面馆|面食|面店|拉面|面条|面家|面庄/,
  轻食: /轻食|沙拉|salad/i,
  盖饭: /盖饭|盖浇|快餐|便当|小碗菜/,
  便当: /便当|简餐|快餐|盒饭/,
  川菜: /川菜|四川|川味|川渝|川香/,
  汉堡: /汉堡|burger|麦当劳|肯德基/i,
  小笼包: /小笼|包子|点心/,
  豆浆: /豆浆|早餐|早饭|油条/,
  三明治: /三明治|三文治|sandwich|赛百味/i,
}

export function matchesDish(place: { name: string; type?: string }, term: string) {
  const description = [place.name, place.type].join(' ')
  return related[term]?.test(description) ?? description.includes(term)
}

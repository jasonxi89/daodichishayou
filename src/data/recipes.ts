import { fetchRecipeByName, type RecipeOut } from '../services/api'
import starter from './starter.json'
import { overridesLocal, reviewedRecipe, publishedRecipes, normalizedName } from '../services/kitchen'

export interface Recipe {
  name: string
  summary: string
  ingredients: string[]
  steps: string[]
  main?: string[]
  minutes?: number | null
  servings?: number | null
  role?: string
  source?: string
  id?: number
  tier?: string
  revision?:number
  legacy?:boolean
}

export interface LocalRecipe extends Recipe {
  main: string[]
}

const summaries: Record<string, string> = {
  "番茄炒蛋": "家常第一菜，酸甜下饭，10分钟搞定",
  "红烧肉": "肥而不腻、入口即化的经典硬菜",
  "宫保鸡丁": "香辣微甜，花生酥脆，经典川菜",
  "麻婆豆腐": "麻辣鲜香，豆腐嫩滑，米饭杀手",
  "糖醋排骨": "酸甜可口，色泽红亮，老少皆宜",
  "鱼香肉丝": "酸甜辣鲜，无鱼胜有鱼的经典川味",
  "回锅肉": "蒜苗飘香、肉片灯盏窝的川菜之王",
  "水煮鱼": "麻辣鲜嫩、鱼片滑嫩的川菜名菜",
  "酸菜鱼": "酸辣开胃，鱼片鲜嫩，汤底浓郁",
  "蛋炒饭": "粒粒分明、蛋香浓郁的快手主食",
  "火锅": "万能社交餐，自选食材涮着吃",
  "小龙虾": "蒜香啤酒小龙虾",
  "炸鸡": "外酥里嫩、金黄诱人的经典美味",
  "鸡胸肉沙拉": "高蛋白低脂，健身减脂首选",
  "清蒸鱼": "鲜嫩原味，简单健康的广式经典",
  "披萨": "芝士拉丝、料足味美的烤箱美食",
  "麻辣烫": "自选食材一锅煮，麻辣鲜香",
  "烤鸭": "皮脆肉嫩，卷饼蘸酱的经典吃法",
  "家常煎豆腐": "老豆腐先煎后焖，外香里嫩",
  "黄焖鸡": "酱香浓郁、鸡肉滑嫩的拌饭神器",
  "凉拌番茄": "切片拌好，放几分钟等它出汁",
  "蒸蛋": "用温水调蛋液，蒸一碗嫩蛋羹",
  "醋溜土豆丝": "冲掉表面淀粉，土豆丝炒起来更清爽",
  "拍黄瓜": "拍开再拌，黄瓜更入味",
  "清炒西兰花": "切成大小相近的小朵，受热更均匀",
  "醋溜白菜": "菜帮先下锅，菜叶最后放"
}

const recipes: Record<string, LocalRecipe> = Object.create(null)
for (const dish of starter) {
  recipes[dish.name] = {
    ...dish,
    summary: summaries[dish.name] ?? `${dish.role} · 参考用时 ${dish.minutes} 分钟`,
    ingredients: dish.ingredients.map(item => `${item.name} ${item.amount}`),
  }
}

// API 缓存
const apiCache: Record<string, Recipe> = Object.create(null)

export function getLocalRecipe(name: string): LocalRecipe | null {
  const key = LEGACY_NAMES.get(name) ?? name
  if(overridesLocal(name))return reviewedRecipe(name) ?? null
  return reviewedRecipe(key) ?? (!overridesLocal(key) ? recipes[key] ?? null : null)
}

// Use the owner's published quantities and suppress unavailable local versions.
export function cookingRecipes() {
  return [...publishedRecipes().filter(d => d.main.length), ...Object.values(recipes).filter(d => !overridesLocal(d.name))]
}

// Always show the real title of a local variant, including the renamed original recipe.
const LEGACY_NAMES = new Map([['自制豆腐','家常煎豆腐'],['家常豆腐','家常煎豆腐'],['土豆丝','醋溜土豆丝'],['清蒸鲈鱼','清蒸鱼']])
const ALIASES = new Map(Object.entries({
  西红柿:['番茄'], 豆腐:['嫩豆腐','老豆腐'], 鸡腿:['鸡腿肉'], 肉末:['猪肉末','猪肉馅'],
  猪肉馅:['肉末','猪肉末'], 排骨:['小排','猪排骨'], 猪排骨:['排骨','小排'], 米饭:['隔夜米饭','剩饭'],
  番茄: ['西红柿'], 蛋清: ['鸡蛋'],
  嫩豆腐: ['豆腐'], 老豆腐: ['豆腐'], 猪肉末: ['肉末', '猪肉馅'],
  小排: ['排骨', '猪排骨'], 草鱼: ['鱼'], 鲈鱼: ['鱼'],
  隔夜米饭: ['米饭', '剩饭'], 土豆片: ['土豆'], 黄瓜条: ['黄瓜'],
  鸡腿肉: ['鸡腿'], '鸡腿/鸡翅': ['鸡腿', '鸡翅'], '培根/火腿': ['培根', '火腿'],
}))

export function hasIngredient(selected: Set<string>, name: string) {
  const n=normalizedName(name)
  return selected.has(n) || !!ALIASES.get(n)?.some(alias => selected.has(alias))
}

export function findLocalRecipesByIngredients(ingredients: string[], limit = 3, allowExtra = false, include:(recipe:LocalRecipe)=>boolean=()=>true) {
  const selected = new Set(ingredients.map(normalizedName).filter(Boolean))
  const have = (name: string) => hasIngredient(selected, name)
  return cookingRecipes()
    .filter(include)
    .map(recipe => {
      const missing = recipe.main.filter(name => !have(name))
      return { recipe, missing, matches: recipe.main.length - missing.length }
    })
    .filter(({ matches, missing }) => matches > 0 && missing.length <= (allowExtra ? 2 : 0))
    .sort((a, b) => a.missing.length - b.missing.length || b.matches - a.matches)
    .slice(0, limit)
    .map(({ recipe, missing }) => ({ ...recipe, extra_ingredients: missing }))
}

// 解析后端 ingredients_json（[{name, amount}] 数组），失败时回退到 ingredients_text
function parseIngredients(item: RecipeOut): string[] {
  if (item.ingredients_json) {
    try {
      const data = JSON.parse(item.ingredients_json)
      if (Array.isArray(data)) {
        const parsed = data
          .map((entry) => {
            if (typeof entry === 'string') return entry.trim()
            const ingredientName = (entry && entry.name) || ''
            const amount = (entry && entry.amount) || ''
            return `${ingredientName} ${amount}`.trim()
          })
          .filter((s) => s.length > 0)
        if (parsed.length > 0) return parsed
      }
    } catch {
      // JSON 解析失败，回退到 ingredients_text
    }
  }
  if (item.ingredients_text) {
    const parsed = item.ingredients_text.split(/[\s,，;；]+/).filter((s) => s.length > 0)
    if (parsed.length > 0) return parsed
  }
  return ['暂无食材信息']
}

// 解析后端 steps_json（[{text}] 或字符串数组）
function parseSteps(item: RecipeOut): string[] {
  if (item.steps_json) {
    try {
      const data = JSON.parse(item.steps_json)
      if (Array.isArray(data)) {
        const parsed = data
          .map((entry) => (typeof entry === 'string' ? entry : String((entry && entry.text) || '')).trim())
          .filter((s) => s.length > 0)
        if (parsed.length > 0) return parsed
      }
    } catch {
      // JSON 解析失败，回退到兜底
    }
  }
  return ['暂无步骤信息']
}

// 摘要：优先评分/做过人数，其次首步截断，兜底生成
function buildSummary(item: RecipeOut, steps: string[]): string {
  if (item.steps_source === 'llm') return 'AI 补写步骤，请先核对用料和做法'
  const parts: string[] = []
  if (item.rating) parts.push(`评分 ${item.rating}`)
  if (item.made_count > 0) parts.push(`${item.made_count}人做过`)
  if (item.author) parts.push(`by ${item.author}`)
  if (parts.length > 0) return parts.join(' · ')
  if (steps[0] && steps[0] !== '暂无步骤信息') {
    return steps[0].substring(0, 30) + (steps[0].length > 30 ? '...' : '')
  }
  return `${item.name}的做法`
}

function mapRecipeOutToRecipe(item: RecipeOut, fallbackName: string): Recipe {
  const steps = parseSteps(item)
  return {
    name: item.name || fallbackName,
    legacy:true,
    source: item.steps_source ?? 'unknown',
    tier: item.catalog_state,
    summary: buildSummary(item, steps),
    ingredients: parseIngredients(item),
    steps,
  }
}

export async function fetchRecipeFromAPI(name: string): Promise<Recipe | null> {
  // 先查缓存
  if (apiCache[name]) return apiCache[name]

  try {
    const item = await fetchRecipeByName(name)
    if (!item) return null
    const recipe = mapRecipeOutToRecipe(item, name)
    apiCache[name] = recipe
    return recipe
  } catch {
    // API 调用失败，静默降级返回 null（调用方显示"暂无菜谱"）
    return null
  }
}

export default recipes

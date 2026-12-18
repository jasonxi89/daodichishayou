import { useState, useMemo } from 'react'
import Taro, { useRouter } from '@tarojs/taro'
import { Button, Image, Input, View, Text } from '@tarojs/components'
import { getLocalRecipe, type LocalRecipe } from '../../data/recipes'
import ShoppingList, { ShoppingButton, useShoppingList } from '../../components/ShoppingList'
import { rememberMeal } from '../../utils/mealHistory'
import { readLocal, splitNames, uniqueNames, writeLocal } from '../../utils/localData'
import { flip, useTaste, allowed } from '../../utils/taste'
import { useCatalog } from '../../services/kitchen'
import {
  PLAN_INPUT,
  familyPlan,
  readRemainder,
  saveRemainder,
  WEEK_PLAN,
  tableOptions,
  additions,
  shoppingIngredients,
  threeDays,
  readPlan,
  type Table,
} from '../../utils/planner'
import { COMMON_INGREDIENTS } from '../ingredient/recommendationConfig'
import basket from '../../assets/market-basket.png'

function Selector({
  value,
  choices,
  change,
  suffix,
}: {
  value: number
  choices: number[]
  change: (v: number) => void
  suffix: string
}) {
  return (
    <View className='club-segment club-grow'>
      {choices.map((n) => (
        <Button
          key={n}
          className={`club-chip ${value === n ? 'chosen' : ''}`}
          aria-pressed={n === value}
          onClick={() => change(n)}
        >
          {n ? `${n}${suffix}` : '不限'}
        </Button>
      ))}
    </View>
  )
}
function People({ value, change }: { value: number; change: (v: number) => void }) {
  return (
    <View className='club-segment club-grow'>
      <Button
        className='club-chip'
        aria-label='减少一人'
        disabled={value <= 1}
        onClick={() => change(value - 1)}
      >
        －
      </Button>
      <Selector
        choices={Array.from(new Set([1, 2, 3, 4, ...(value > 4 ? [value] : [])]))}
        value={value}
        change={change}
        suffix='人'
      />
      <Button
        className='club-chip'
        aria-label='增加一人'
        disabled={value >= 240}
        onClick={() => change(value + 1)}
      >
        ＋
      </Button>
    </View>
  )
}
const base = ['鸡蛋', '番茄', '青椒', '黄瓜', '土豆', '猪肉', '豆腐', '白菜']
const showRecipe = (n: string, local = false) =>
  Taro.navigateTo({ url: `/pages/recipe/recipe?name=${encodeURIComponent(n)}${local ? '&private=1' : ''}` })
export default function Plan() {
  const from = useRouter().params.from
  const { taste } = useTaste()
  const catalog = useCatalog()
  const list = useShoppingList()
  const [pantry, setPantry] = useState<string[]>(() =>
    from === 'pantry' ? uniqueNames(readLocal(PLAN_INPUT)) : []
  )
  const [must, setMust] = useState<string[]>([])
  const [text, input] = useState('')
  const [count, setCount] = useState(2)
  const [initial] = useState(() => (from === 'family' ? familyPlan() : { names: [], people: 2 }))
  const [people, setPeople] = useState(initial.people)
  const [paired, setPaired] = useState(false)
  const [note, setNote] = useState(readRemainder)
  const [leaves, setLeaves] = useState<string[]>([])
  const [storing, setStoring] = useState(false)
  const [maxTime, limit] = useState(0)
  const [extra, allow] = useState(false)
  const [locks, pin] = useState<string[]>([])
  const [seen, used] = useState<string[]>([])
  const [table, choose] = useState<Table | null>(null)
  const [saved, mark] = useState(false)
  const [weeks, setPlan] = useState(readPlan)
  const [family, showFamily] = useState<string[]>(initial.names)
  const [expanded, expand] = useState(false)
  const conditions = { count, pantry, must, extra, locks, taste, maxTime, paired, avoid: catalog.muted }
  const options = useMemo(
    () => tableOptions({ count, pantry, must, extra, locks, taste, maxTime, paired, avoid: catalog.muted }),
    [count, pantry, must, extra, locks, taste, maxTime, paired, catalog.muted]
  )
  const more = options.find((t) => !seen.includes(t.key))
  const ideas = additions(pantry, taste).slice(0, 3)
  const setMeal = (t: Table) => {
    setStoring(false)
    setLeaves([])
    choose(t)
    used([...seen, t.key])
    mark(false)
    Taro.pageScrollTo?.({ scrollTop: 0, duration: 100 })
  }
  const reset = () => {
    setStoring(false)
    setLeaves([])
    choose(null)
    used([])
    pin([])
    mark(false)
    showFamily([])
  }
  const record = (names: string[]) => {
    if (rememberMeal('在家做', names)) {
      mark(true)
      Taro.showToast({ title: '已记下这一餐', icon: 'none' })
    }
  }
  const adjust = (n: number) => {
    setPeople(n)
  }
  const shopping = (name: string, names: string[], servings: number) => {
    const rows = names.map(getLocalRecipe).filter((v): v is LocalRecipe => !!v?.servings)
    if (rows.length) list.add(name, shoppingIngredients(rows, servings), true)
  }
  const makePlan = () => {
    if (!table) return
    const three = threeDays(
      table,
      tableOptions({ ...conditions, locks: [], must: [], pantry: pantry.filter((n) => !must.includes(n)) }),
      people
    )
    if (three.length < 3) {
      Taro.showToast({ title: '可用主菜不足三种，试着放宽条件', icon: 'none' })
      return
    }
    if (writeLocal(WEEK_PLAN, three)) setPlan(three)
  }

  const names = table?.names ?? family
  function canUse(name: string) {
    const dish = getLocalRecipe(name)
    return !!dish?.servings && allowed(taste, name, dish.ingredients)
  }
  const actionable = names.filter(canUse)
  const upcoming = weeks.flatMap((day) => day.names)
  const ready = weeks.length === 3 && weeks.every((d) => d.people === weeks[0].people) && upcoming.every(canUse)
  const leftOptions = uniqueNames([...pantry, ...actionable.flatMap((n) => getLocalRecipe(n)?.main ?? [])])
  const stock = uniqueNames([...base, ...(expanded ? Object.values(COMMON_INGREDIENTS).flat() : []), ...pantry])
  const card = (
    <View>
      <View className='club-line'>
        <Text className='club-heading'>今晚这一桌</Text>
        <Button className='club-text' onClick={reset}>
          重新选
        </Button>
      </View>
      {table && (
        <Text className='club-note'>
          顺做约 {table.minutes} 分钟 ·{' '}
          {table.missing.length
            ? '补买 ' + table.missing.join('、')
            : pantry.length
              ? '已选主料够用'
              : '按菜谱备料'}
        </Text>
      )}
      {names.map((n, i) => (
        <View className='club-ticket' key={n}>
          <View className='club-grow'>
            <Text className='club-caption'>{getLocalRecipe(n)?.role || '家人点菜'}</Text>
            <Text className='club-name'>{n}</Text>
          </View>
          <Button className='club-text' onClick={() => showRecipe(n, !table)}>
            看做法
          </Button>
          {table && count > 1 && (
            <Button
              aria-label={`保留${n}`}
              className={`club-chip ${locks[i] ? 'chosen' : ''}`}
              onClick={() => pin(names.map((v, j) => (j === i ? (locks[i] ? '' : v) : locks[j] || '')))}
            >
              {locks[i] ? '已保留' : '保留'}
            </Button>
          )}
        </View>
      ))}
      {actionable.length !== names.length && (
        <Text className='club-note'>缺份量、已停用或与偏好冲突的菜不计入用量，请逐道核对。</Text>
      )}
      <View className='club-actions'>
        {table && (
          <Button className='club-alt' disabled={!more} onClick={() => more && setMeal(more)}>
            {more ? '换未保留的菜' : '没有其他组合'}
          </Button>
        )}
        <Button className='club-cta' disabled={saved} onClick={() => record(names)}>
          {saved ? '已记下' : '就吃这桌'}
        </Button>
      </View>
      <Text className='club-heading ruled'>合并备料</Text>
      <People value={people} change={adjust} />
      <Text className='club-caption'>
        按人数估算，整件食材向上取整。调料和步骤按原方核对，默认不扣减家中库存。
      </Text>
      <View className='club-choice'>
        {shoppingIngredients(
          actionable.map((n) => getLocalRecipe(n)!),
          people
        ).map((item, i) => (
          <Text key={i} className='club-chip'>
            {item}
          </Text>
        ))}
      </View>
      <View className='club-actions'>
        <Button
          className='club-alt'
          disabled={!actionable.length}
          onClick={() => shopping(`${people}人桌 · ${actionable.join('、')}`, actionable, people)}
        >
          加入买菜清单
        </Button>
        {table && (
          <Button className='club-text' onClick={makePlan}>
            排三天晚饭
          </Button>
        )}
      </View>
      {!!leftOptions.length && (
        <View>
          <Button className='club-text' onClick={() => setStoring(!storing)}>
            记下明天还想用的食材
          </Button>
          {storing && (
            <>
              <Text className='club-caption'>
                只记录剩下的食材名，明天配菜时可带入。请按实际储存情况确认新鲜度。
              </Text>
              <View className='club-choice'>
                {leftOptions.map((n) => (
                  <Button
                    key={n}
                    aria-pressed={leaves.includes(n)}
                    className={`club-chip ${leaves.includes(n) ? 'chosen' : ''}`}
                    onClick={() => setLeaves(flip(leaves, n))}
                  >
                    {n}
                  </Button>
                ))}
              </View>
              <Button
                className='club-alt'
                disabled={!leaves.length}
                onClick={() => {
                  if (saveRemainder(leaves)) {
                    setNote(readRemainder())
                    setStoring(false)
                    Taro.showToast({ title: '已记到明天', icon: 'none' })
                  }
                }}
              >
                存到明天
              </Button>
            </>
          )}
        </View>
      )}
    </View>
  )
  return (
    <View className='companion paper-texture'>
      <View className='club-line'>
        <Text className='club-eyebrow'>在家做 · 参考配方</Text>
        <ShoppingButton list={list} />
      </View>
      {names.length ? (
        card
      ) : (
        <View>
          <View className='club-hero'>
            <View className='club-grow'>
              <Text className='club-title'>配一桌家常菜</Text>
              <Text className='club-caption'>两道配一主一辅，三道再加汤。</Text>
            </View>
            <Image className='club-hero__art' src={basket} mode='aspectFit' />
          </View>
          <View className='club-line'>
            <Text>人数</Text>
            <People value={people} change={adjust} />
          </View>
          <View className='club-line'>
            <Text>道数</Text>
            <Selector value={count} choices={[1, 2, 3]} change={setCount} suffix='道' />
          </View>
          {count > 1 && (
            <View className='club-line'>
              <Button
                className={`club-chip ${paired ? 'chosen' : ''}`}
                aria-pressed={paired}
                onClick={() => setPaired(!paired)}
              >
                一荤一素
              </Button>
              <Text className='club-caption club-grow'>按已知主料搭配，鸡蛋算荤。请自行核对调料。</Text>
            </View>
          )}
          <View className='club-line'>
            <Text>用时</Text>
            <Selector value={maxTime} choices={[15, 30, 60, 0]} change={limit} suffix='分内' />
          </View>
          <View className='club-line'>
            <Text className='club-heading'>家里有什么？</Text>
            <Button
              className='club-text'
              onClick={() => {
                setPantry([])
                setMust([])
              }}
            >
              清空
            </Button>
          </View>
          {!!note.names.length && (
            <View className='club-card'>
              <Text className='club-name'>
                {note.today ? '昨天留下的' : '留给明天'} · {note.names.join('、')}
              </Text>
              <Text className='club-caption'>请按记录日期处理。先确认食材仍适合食用。</Text>
              <View className='club-line'>
                <Button
                  className='club-text'
                  onClick={() => setPantry(uniqueNames([...pantry, ...note.names]))}
                >
                  带入配菜
                </Button>
                <Button
                  className='club-text'
                  onClick={() => {
                    if (saveRemainder([])) setNote(readRemainder())
                  }}
                >
                  移除记录
                </Button>
              </View>
            </View>
          )}
          <Text className='club-caption'>不选就不限食材。选好后，只匹配主料够用的菜，油盐等调料另备。</Text>
          <View className='club-choice'>
            {stock.map((n) => (
              <Button
                className={`club-chip ${pantry.includes(n) ? 'chosen' : ''}`}
                key={n}
                onClick={() => {
                  setPantry(flip(pantry, n))
                  setMust(must.filter((m) => m !== n))
                }}
              >
                {n}
              </Button>
            ))}
            <Button className='club-text' onClick={() => expand(!expanded)}>
              {expanded ? '收起' : '更多食材'}
            </Button>
          </View>
          <View className='club-line'>
            <Input
              className='club-input'
              value={text}
              placeholder='还可以输入食材名'
              onInput={(e) => input(e.detail.value)}
            />
            <Button
              className='club-chip'
              onClick={() => {
                setPantry(uniqueNames([...pantry, ...splitNames(text)]))
                input('')
              }}
            >
              添加
            </Button>
          </View>
          {!!pantry.length && (
            <>
              <Text className='club-heading'>快到期 · 这顿一定要用</Text>
              <View className='club-choice'>
                {pantry.map((n) => (
                  <Button
                    aria-label={`一定用${n}`}
                    className={`club-chip ${must.includes(n) ? 'rejected' : ''}`}
                    key={n}
                    onClick={() => setMust(flip(must, n))}
                  >
                    {n}
                  </Button>
                ))}
              </View>
              <Button className={`club-chip ${extra ? 'chosen' : ''}`} onClick={() => allow(!extra)}>
                {extra ? '已允许' : '允许'}整桌补买 1 种主料
              </Button>
            </>
          )}
          {!options.length && (
            <Text className='club-note'>没有满足全部条件的组合。尝试少锁一种食材、减少道数或放宽时间。</Text>
          )}
          <View className='club-actions'>
            <Button className='club-cta' disabled={!options.length} onClick={() => setMeal(options[0])}>
              帮我配菜
            </Button>
          </View>
          {!!ideas.length && <Text className='club-heading ruled'>只差一样，还能做</Text>}
          {ideas.map((row) => (
            <View key={row.name} className='club-ticket'>
              <View className='club-grow'>
                <Text className='club-name'>
                  {row.name} · 多 {row.foods.length} 道
                </Text>
                <Text className='club-caption'>{row.foods.slice(0, 3).join('、')}</Text>
              </View>
              <Button className='club-text' onClick={() => list.add('补买主料', [row.name])}>
                加清单
              </Button>
            </View>
          ))}
        </View>
      )}
      {!!weeks.length && (
        <View className='club-card'>
          <Text className='club-heading'>
            {ready ? '三天晚饭' : '计划待更新'} · {weeks[0].people} 人份
          </Text>
          {!ready && <Text className='club-note'>配方已停用或与当前偏好冲突，请重新排三天。</Text>}
          {weeks.map((day) => (
            <View key={day.date}>
              <Text className='club-caption'>{day.date}</Text>
              <View className='club-choice'>
                {day.names.map((n) => (
                  <Button className='club-chip' key={n} onClick={() => showRecipe(n)}>
                    {n}
                  </Button>
                ))}
              </View>
            </View>
          ))}
          <View className='club-line'>
            <Button
              className='club-text'
              disabled={!ready}
              onClick={() =>
                shopping(`三天晚饭 · ${weeks[0].date} · ${weeks[0].people}人`, upcoming, weeks[0].people)
              }
            >
              三天合并采购
            </Button>
            <Button
              className='club-text'
              onClick={() => {
                if (writeLocal(WEEK_PLAN, [])) setPlan([])
              }}
            >
              清除计划
            </Button>
          </View>
        </View>
      )}
      <ShoppingList list={list} />
    </View>
  )
}

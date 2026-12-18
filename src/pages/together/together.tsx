import { View, Button, Input, Image, Text } from '@tarojs/components'
import Taro, { useRouter, useShareAppMessage } from '@tarojs/taro'
import { useEffect, useState, useRef } from 'react'
import { readLocal, splitNames, uniqueNames, writeLocal } from '../../utils/localData'
import { allowed, flip, ordered, useTaste } from '../../utils/taste'
import {
  sharedChoices,
  rollTogether,
  type Vote,
  type Room,
  gatherOrders,
  type MealOrder,
} from '../../utils/chooseTogether'
import { rememberMeal } from '../../utils/mealHistory'
import { FAMILY_PLAN } from '../../utils/planner'
import { call, isMuted, message } from '../../services/kitchen'
import { foodForMeal } from '../../data/defaultFoods'
import { getLocalRecipe } from '../../data/recipes'
import { getMealName } from '../../utils/dateLabel'
import {
  findOwner,
  forgetInvitation,
  storeInvitation,
  invitations,
  type Invitation,
} from '../../utils/invitations'
import cover from '../../assets/meal-cover.png'
import cup from '../../assets/fortune-cup.png'

type Stage = 'choose' | 'pass' | 'other' | 'result' | 'wait' | 'error'
export default function Together() {
  const params = useRouter().params
  const linked = params.code || ''
  const [code, setCode] = useState(linked)
  const [room, showRoom] = useState<Room | null>(null)
  const family = room ? room.kind === 'family' : params.kind === 'family'
  const kind = family ? 'family' : 'duo'
  const [last, keep] = useState(() => findOwner(kind))
  const [owner, setOwner] = useState(() => (linked ? findOwner(kind, linked)?.owner || '' : ''))
  const [stage, step] = useState<Stage>(linked ? 'wait' : 'choose')
  const { taste } = useTaste()
  const [pool] = useState(() => {
    const saved = readLocal('invitationFoods')
    const choices = uniqueNames(saved)
    return (Array.isArray(saved) ? choices : foodForMeal(getMealName(new Date().getHours()))).filter((n) =>
      !isMuted(n) && allowed(taste, n, getLocalRecipe(n)?.ingredients)
    )
  })
  const [foods, setFoods] = useState(() => ordered(pool, taste).slice(0, 5))
  const [a, setA] = useState<Vote[]>([])
  const [b, setB] = useState<Vote[]>([])
  const [seen, skip] = useState<string[]>([])
  const [draft, input] = useState('')
  const [mine, update] = useState<string[]>([])
  const [people, size] = useState(1)
  const [guest, remember] = useState(() => invitations().find((i) => i.code === linked)?.guest || '')
  const [finalMenu, setFinal] = useState<string[]>([])
  const [selectedRevision, setRevision] = useState<number>()
  const [localOrders, saveOrders] = useState<MealOrder[]>([])
  const [done, confirm] = useState(false)
  const [busy, wait] = useState(false)
  const [fail, report] = useState('')
  const [retry, requestAgain] = useState(0)
  const [cook, cookName] = useState('')
  const [who, assign] = useState('')
  const [localResult, decide] = useState<string[]>([])
  const voters = sharedChoices(foods, a, b)
  const orders = room?.orders || localOrders
  const counts = gatherOrders(orders)
  const total = room?.people ?? orders.reduce((sum, o) => sum + o.people, 0)
  const candidates = room?.foods || foods
  const winner = room?.result ?? localResult
  const refreshed = useRef(0)
  const activeRoom = useRef(code)
  activeRoom.current = code
  const items = readLocal('customFoodList')
  const custom = items && typeof items === 'object' ? Object.values(items).flat() : []
  const available = uniqueNames([
    ...taste.likes,
    ...custom,
    ...pool,
    '番茄炒蛋',
    '青椒肉丝',
    '清炒西兰花',
    '黄瓜蛋花汤',
  ]).filter((n) => n.length <= 40 && !isMuted(n) && allowed(taste, n, getLocalRecipe(n)?.ingredients))
  const path = `/pages/together/together?kind=${family ? 'family' : 'duo'}`
  const writing = useRef(false)
  const roomRef = useRef(room)
  roomRef.current = room
  const revision = useRef(selectedRevision)
  revision.current = selectedRevision
  const alreadyLoaded = useRef('')
  useShareAppMessage(() => ({
    title: family ? '家里开饭啦，来点几道菜' : '这顿一起定，选出你想吃的',
    path:
      code && owner && room && stage === 'wait' && Date.parse(room.expires_at) > Date.now()
        ? `${path}&code=${encodeURIComponent(code)}`
        : '/pages/index/index',
    imageUrl: cover,
  }))
  useEffect(() => {
    if (!code || (stage !== 'wait' && stage !== 'result')) return
    if (!/^[\w-]{20,60}$/.test(code)) {
      step('error')
      report('邀请格式不对')
      return
    }
    let disposed = false
    let paused = false
    let loading = false
    let timer: ReturnType<typeof setTimeout>
    const expire = () => {
      forgetInvitation(code, kind)
      keep(findOwner(kind))
      step('error')
      report('邀请已失效')
    }
    const schedule = () => {
      clearTimeout(timer)
      if (disposed || paused) return
      const ttl = Date.parse(roomRef.current?.expires_at || '') - Date.now()
      if (ttl <= 0) {
        expire()
        return
      }
      if (stage === 'result') {
        if (Number.isFinite(ttl)) timer = setTimeout(expire, Math.min(2147483647, ttl))
        return
      }
      timer = setTimeout(() => {
        void load()
      }, 10000)
    }
    const load = async () => {
      if (disposed || paused || loading) return
      if (writing.current) {
        schedule()
        return
      }
      if (Date.parse(roomRef.current?.expires_at || '') <= Date.now()) {
        expire()
        return
      }
      loading = true
      const tick = ++refreshed.current
      try {
        const data = await call<Room>('meals/' + code, undefined, owner)
        if (disposed || paused || tick !== refreshed.current || activeRoom.current !== code) return
        if (!Array.isArray(data.foods)) throw Error('邀请不可用')
        if (revision.current != null && revision.current !== data.revision && !data.closed) {
          setFinal([])
          setRevision(undefined)
          report('家人改了点单，请重新核对')
        } else report('')
        roomRef.current = data
        showRoom(data)
        if (data.closed) step('result')
      } catch (err) {
        if (disposed || paused || tick !== refreshed.current) return
        if (err instanceof Error && err.message.includes('失效')) {
          expire()
          return
        }
        report(err instanceof Error ? err.message : '连接失败')
        if (!roomRef.current) step('error')
      } finally {
        loading = false
        schedule()
      }
    }
    const hide = () => {
      paused = true
      clearTimeout(timer)
      refreshed.current++
    }
    const show = () => {
      paused = false
      clearTimeout(timer)
      void load()
    }
    if (alreadyLoaded.current === code || stage === 'result') {
      alreadyLoaded.current = ''
      schedule()
    } else void load()
    Taro.onAppShow(show)
    Taro.onAppHide?.(hide)
    return () => {
      disposed = true
      clearTimeout(timer)
      Taro.offAppShow(show)
      Taro.offAppHide?.(hide)
    }
  }, [code, owner, stage, kind, retry])

  const reset = () => {
    refreshed.current++
    setCode('')
    showRoom(null)
    setOwner('')
    setFinal([])
    setRevision(undefined)
    step('choose')
    setA([])
    setB([])
    skip([])
    update([])
    confirm(false)
    report('')
    decide([])
    saveOrders([])
    size(1)
    remember('')
    assign('')
    cookName('')
    input('')
  }
  const send = async (action: () => Promise<void>) => {
    if (writing.current) return
    writing.current = true
    wait(true)
    refreshed.current++
    try {
      await action()
    } catch (err) {
      message(err)
      if (code && err instanceof Error && /更新|失效/.test(err.message)) {
        report(err.message)
        setFinal([])
        setRevision(undefined)
        requestAgain((n) => n + 1)
      }
    } finally {
      writing.current = false
      wait(false)
    }
  }
  const invite = () =>
    send(async () => {
      const result = await call<Room & Invitation>('meals', {
        kind: family ? 'family' : 'duo',
        foods,
        votes: family ? [] : foods.map((_, i) => a[i] || 0),
      })
      if (!result.code || !result.owner) throw Error('邀请服务暂不可用，可同屏选择')
      const inviteData: Invitation = {
        kind,
        code: result.code,
        owner: result.owner,
        expires_at: result.expires_at,
      }
      if (!storeInvitation(inviteData)) {
        await call('meals/' + result.code, undefined, result.owner, 'DELETE')
        return
      }
      alreadyLoaded.current = result.code
      keep(inviteData)
      setCode(result.code)
      setOwner(result.owner)
      update([])
      showRoom(result)
      step('wait')
    })
  const submit = () =>
    send(async () => {
      let token: string | undefined
      if (family && !guest) {
        token = invitations().find((i) => i.code === code)?.pending || room?.order_token
        if (!token || !room) throw Error('请重新打开邀请再点菜')
        if (!storeInvitation({ kind, code, pending: token, expires_at: room.expires_at })) return
      }
      const result = await call<Room & { guest?: string }>(
        `meals/${code}/reply`,
        {
          votes: family ? [] : candidates.map((_, i) => b[i] || 0),
          order: family ? mine.map((n) => candidates.indexOf(n)) : [],
          people,
          ...(token ? { order_token: token } : {}),
        },
        guest
      )
      refreshed.current++
      showRoom(result)
      if (result.guest) {
        storeInvitation({ kind, code, guest: result.guest, expires_at: result.expires_at })
        remember(result.guest)
        Taro.showToast({ title: '已更新点菜', icon: 'none' })
      }
      if (result.closed) step('result')
    })
  const revoke = () =>
    send(async () => {
      await call('meals/' + code, undefined, owner, 'DELETE')
      forgetInvitation(code, kind)
      keep(findOwner(kind))
      reset()
    })
  function localPick() {
    const next = rollTogether(voters, seen)
    if (next) {
      skip([...seen, next])
      decide([next])
    } else decide([])
    step('result')
  }
  function vote(i: number, value: Vote) {
    const left = stage === 'choose'
    const votes = left ? [...a] : [...b]
    votes[i] = votes[i] === value ? 0 : value
    if (left) setA(votes)
    else setB(votes)
  }
  const ballot = (left: boolean) => (
    <View>
      <Text className='club-note'>不点就算都行。任一人不吃就排除，优先双方都想吃的，同分随机。</Text>
      {candidates.map((n, i) => (
        <View className='club-ticket' key={n}>
          <Text className='club-grow club-name'>{n}</Text>
          {([-1, 1] as Vote[]).map((v) => {
            const on = (left ? a : b)[i] === v
            const label = v > 0 ? '想吃' : '不吃'
            return (
              <Button
                key={v}
                aria-label={label + n}
                aria-pressed={on}
                className={`club-chip ${on ? (v > 0 ? 'chosen' : 'rejected') : ''}`}
                onClick={() => vote(i, v)}
              >
                {label}
              </Button>
            )
          })}
        </View>
      ))}
    </View>
  )
  const menu = (names: string[], picked: string[], set: (v: string[]) => void) => (
    <View className='club-choice'>
      {names.map((n) => (
        <Button
          key={n}
          className={`club-chip ${picked.includes(n) ? 'chosen' : ''}`}
          aria-pressed={picked.includes(n)}
          onClick={() => set(flip(picked, n))}
        >
          {n}
        </Button>
      ))}
    </View>
  )
  const setup = stage === 'choose' && (
    <View>
      {!!last?.code && Date.parse(last.expires_at) > Date.now() && (
        <Button
          className='club-alt'
          onClick={() => {
            setOwner(last.owner || '')
            setCode(last.code)
            step('wait')
          }}
        >
          回到上次邀请
        </Button>
      )}
      {!foods.length && <Text className='club-note'>没有可选菜名，请手动添加或调整偏好。</Text>}
      {family ? (
        <>
          <Text className='club-heading'>从收藏和自定义菜单里选</Text>
          {menu(uniqueNames([...foods, ...available]), foods, (v) => {
            if (v.length <= 30) setFoods(v)
          })}
        </>
      ) : (
        <>
          {ballot(true)}
          <Button
            className='club-text'
            onClick={() => {
              setFoods(ordered(pool, taste).slice(0, 5))
              setA([])
            }}
          >
            换一组
          </Button>
        </>
      )}
      <View className='club-line'>
        <Input
          className='club-input'
          value={draft}
          onInput={(e) => input(e.detail.value)}
          maxlength={500}
          placeholder='自填菜名，用顿号隔开'
        />
        <Button
          className='club-chip'
          onClick={() => {
            const next = splitNames(draft)
            if (next.some((n) => isMuted(n) || !allowed(taste, n, getLocalRecipe(n)?.ingredients))) {
              message(Error('含已避开的菜，请调整菜名或偏好'))
              return
            }
            if (!next.length || next.length > 30 || next.some((n) => n.length > 40)) {
              message(Error('最多 30 道，每项不超过 40 字'))
              return
            }
            setFoods(next)
            setA([])
            input('')
          }}
        >
          换成这些
        </Button>
      </View>
      <Text className='club-caption'>
        发起微信邀请仅提交本轮菜名和你的选择。
        {family ? '点菜单 24 小时有效。' : '第二人提交后定案，邀请 2 小时有效。'}持有链接的朋友可参与。
      </Text>
      <View className='club-actions'>
        <Button className='club-alt' disabled={!foods.length} onClick={() => step(family ? 'other' : 'pass')}>
          同屏{family ? '点菜' : '轮流选'}
        </Button>
        <Button className='club-cta' disabled={!foods.length || busy} onClick={invite}>
          生成微信邀请
        </Button>
      </View>
    </View>
  )
  const ordering = (
    <View>
      <Text className='club-heading'>{guest ? '改一下点单' : '想吃哪些？'}</Text>
      {menu(candidates, mine, update)}
      <View className='club-line'>
        <Text>这份订单的人数</Text>
        <Button className='club-chip' disabled={people === 1} onClick={() => size(people - 1)}>
          －
        </Button>
        <Text>{people}</Text>
        <Button className='club-chip' disabled={people === 12} onClick={() => size(people + 1)}>
          ＋
        </Button>
      </View>
      <View className='club-actions'>
        <Button
          className='club-cta'
          disabled={busy || !mine.length}
          onClick={
            code
              ? submit
              : () => {
                  saveOrders([...orders, { foods: mine, people }])
                  update([])
                  size(1)
                }
          }
        >
          {code ? (guest ? '更新点单' : '提交给家人') : '记下，请下一位点'}
        </Button>
      </View>
      {guest && <Text className='club-note'>已经送达，等发起人确认。可重新选择整份订单替换之前的内容。</Text>}
    </View>
  )
  function selectFinal(names: string[]) {
    setFinal(names)
    setRevision(room?.revision)
  }
  const tally = (
    <View>
      <Text className='club-heading ruled'>
        点菜汇总 · {orders.length} 份点单 · {total} 人
      </Text>
      {!orders.length && <Text className='club-caption'>家人点好后会自动刷新。</Text>}
      {counts.map((r) => (
        <Text className='club-caption' key={r.name}>
          {r.name} · {r.people} 人想吃
        </Text>
      ))}
      {!!orders.length && (
        <>
          <Text className='club-heading'>做饭的人最后确认</Text>
          {menu(candidates, finalMenu, selectFinal)}
          <View className='club-actions'>
            <Button className='club-alt' onClick={() => selectFinal(counts.map((v) => v.name))}>
              采用点单
            </Button>
            <Button
              className='club-cta'
              disabled={busy || !finalMenu.length}
              onClick={() => {
                if (!code) {
                  decide(finalMenu)
                  step('result')
                  return
                }
                void send(async () => {
                  const next = await call<Room>(
                    `meals/${code}/close`,
                    { revision: selectedRevision, order: finalMenu.map((n) => candidates.indexOf(n)) },
                    owner
                  )
                  refreshed.current++
                  showRoom(next)
                  step('result')
                })
              }}
            >
              确认菜单
            </Button>
          </View>
        </>
      )}
    </View>
  )
  return (
    <View className='companion paper-texture'>
      <View className='club-hero'>
        <View className='club-grow'>
          <Text className='club-eyebrow'>
            {family
              ? '一家人，点拿手菜'
              : stage === 'choose'
                ? '第一位先选'
                : stage === 'result'
                  ? '两个人的饭签'
                  : '两人一起选'}
          </Text>
          <Text className='club-title'>{family ? '家庭点菜单' : '这顿一起定'}</Text>
        </View>
        <Image className='club-hero__art' mode='aspectFit' src={cup} />
      </View>
      {setup}
      {stage === 'pass' && (
        <View className='club-card club-card--focus'>
          <Text className='club-heading'>手机交给另一位</Text>
          <Text className='club-caption'>上次的选择已隐藏，接下来只显示你的选择。</Text>
          <View className='club-actions'>
            <Button className='club-cta' onClick={() => step('other')}>
              换我来选
            </Button>
          </View>
        </View>
      )}
      {(stage === 'other' || (stage === 'wait' && room && !owner)) &&
        (family ? (
          <>
            {ordering}
            {!code && tally}
          </>
        ) : (
          <>
            {ballot(false)}
            <View className='club-actions'>
              <Button disabled={busy} className='club-cta' onClick={code ? submit : localPick}>
                看看共同选择
              </Button>
            </View>
          </>
        ))}
      {stage === 'wait' && !!owner && room && (
        <View className='club-card'>
          <Text className='club-caption'>{candidates.join('、')}</Text>
          <View className='club-actions'>
            <Button openType='share' className='club-cta'>
              把邀请发给{family ? '家人' : '朋友'}
            </Button>
          </View>
          {family ? tally : <Text className='club-note'>对方选好后，这里会显示结果。</Text>}
          <Button className='club-text' onClick={revoke}>
            撤销邀请
          </Button>
        </View>
      )}
      {stage === 'wait' && !room && <Text className='club-note'>正在读取邀请…</Text>}
      {stage === 'result' && (
        <View className='club-card'>
          <Text className='club-title'>{winner.length ? winner.join('、') : '这组没有共同选择'}</Text>
          {!!winner.length && (
            <>
              {winner.map((n) => (
                <Button
                  className='club-text'
                  key={n}
                  onClick={() =>
                    Taro.navigateTo({ url: `/pages/recipe/recipe?private=1&name=${encodeURIComponent(n)}` })
                  }
                >
                  看{n}的做法 ›
                </Button>
              ))}
              <View className='club-actions'>
                {family ? (
                  <Button
                    className='club-alt'
                    onClick={() => {
                      if (writeLocal(FAMILY_PLAN, { names: winner, people: total }))
                        Taro.navigateTo({ url: '/pages/plan/plan?from=family' })
                    }}
                  >
                    备料清单
                  </Button>
                ) : (
                  !code &&
                  seen.length < voters.length && (
                    <Button className='club-alt' disabled={done} onClick={localPick}>
                      换一道
                    </Button>
                  )
                )}
                <Button
                  className='club-cta'
                  disabled={done}
                  onClick={() => {
                    if (rememberMeal(family ? '家庭点菜' : '一起定', winner)) confirm(true)
                  }}
                >
                  {done ? '已记下' : '记住这餐'}
                </Button>
              </View>
            </>
          )}
          {family && (
            <View>
              <Text className='club-heading'>今天谁做饭？</Text>
              <Input
                className='club-input'
                placeholder='输入昵称，顿号分隔，仅本机'
                value={who}
                onInput={(e) => assign(e.detail.value)}
              />
              <Button
                className='club-text'
                disabled={!splitNames(who).length}
                onClick={() => {
                  const names = splitNames(who)
                  cookName(names[Math.floor(Math.random() * names.length)])
                }}
              >
                抽一位掌勺
              </Button>
              {!!cook && <Text className='club-note'>今天由{cook}掌勺</Text>}
            </View>
          )}
          {code && owner && (
            <Button className='club-text' onClick={revoke}>
              撤销邀请
            </Button>
          )}
          <Button className='club-text' onClick={reset}>
            重新发起
          </Button>
        </View>
      )}
      {!!fail && <Text className='club-note'>{fail}</Text>}
      {stage === 'error' && (
        <View className='club-actions'>
          <Button className='club-alt' onClick={reset}>
            自己选一桌
          </Button>
          <Button
            className='club-cta'
            onClick={() => {
              report('')
              requestAgain(retry + 1)
              step('wait')
            }}
          >
            重试
          </Button>
        </View>
      )}
    </View>
  )
}

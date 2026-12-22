'use client'

import type { CSSProperties } from 'react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { getStoredToken, LoginModal } from '@/components/auth/login-modal'
import { RebateHistoryModal } from '@/components/rebate/history-modal'
import type { ApiResult } from '@/lib/response'
import styles from './rebate.module.css'

const r = (value: number) => `calc(${value} * var(--rpx))`
const UNIT = '水晶'
const RULES_ARTICLE_ID = 20
const NAV_HEIGHT = 60

// 客户端东八区日期；不引入 hong-kong-time（含 drizzle）
function todayHongKong(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

type UserFlowRuleItem = {
  is_cur_rule: number
  is_finish: number
  milk_subsidy_lower: number
  rate: number
}

type UserFlowRule = {
  es_price: number
  list: UserFlowRuleItem[]
  total_price: number
  coin_type: string
  next_grade_diff: number
  milk_subsidy_play_type: string
}

type ArticleItem = {
  title: string
  content: string
}

async function fetchApi<T>(
  path: string,
  withAuth = false,
): Promise<{ ok: boolean, unauthorized: boolean, data: T | null }> {
  const headers: HeadersInit = {}
  if (withAuth) {
    const token = getStoredToken()
    if (token) headers.Authorization = `Bearer ${token}`
  }
  try {
    const res = await fetch(path, { headers, cache: 'no-store' })
    if (res.status === 401) return { ok: false, unauthorized: true, data: null }
    const json = (await res.json()) as ApiResult<T>
    if (json.code !== 0) return { ok: false, unauthorized: false, data: null }
    return { ok: true, unauthorized: false, data: json.data }
  }
  catch {
    return { ok: false, unauthorized: false, data: null }
  }
}

export function RebatePage() {
  const router = useRouter()
  const [loginOpen, setLoginOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [article, setArticle] = useState<ArticleItem>({ title: '', content: '' })
  const [rule, setRule] = useState<UserFlowRule | null>(null)
  const today = useMemo(() => todayHongKong(), [])

  const loadRule = useCallback(async () => {
    const token = getStoredToken()
    if (!token) {
      setRule(null)
      setLoaded(false)
      setLoginOpen(true)
      return
    }
    const res = await fetchApi<UserFlowRule>('/api/client/user/getUserFlowRuleList', true)
    if (res.unauthorized) {
      setRule(null)
      setLoaded(false)
      setLoginOpen(true)
      return
    }
    setRule(res.data)
    setLoaded(true)
  }, [])

  useEffect(() => {
    void fetchApi<ArticleItem>(`/api/client/global/articleDetail?article_id=${RULES_ARTICLE_ID}`)
      .then((res) => {
        if (res.data) setArticle({ title: res.data.title || '', content: res.data.content || '' })
      })
    void loadRule()
  }, [loadRule])

  const list = rule?.list ?? []
  const pendingIndex = list.findIndex(item => Number(item.is_finish) === 0)
  const isAll = list.length > 0 && pendingIndex < 0
  const currentStage = pendingIndex + 1

  const pageStyle: CSSProperties = {
    backgroundImage: 'linear-gradient(to bottom, #FFDD55, #F8F8F8, #F8F8F8)',
    backgroundColor: '#F8F8F8',
  }

  return (
    <div className="hx-shell" style={pageStyle}>
      <header
        className="relative shrink-0"
        style={{
          boxSizing: 'content-box',
          height: NAV_HEIGHT,
          paddingTop: 'env(safe-area-inset-top)',
        }}
      >
        <div className="relative flex h-full items-center justify-center" style={{ paddingLeft: 15, paddingRight: 15 }}>
          <button
            type="button"
            onClick={() => router.back()}
            style={{
              position: 'absolute',
              left: 15,
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: r(4),
              cursor: 'pointer',
              padding: 0,
            }}
          >
            <img src="/static/images/roll-back.png" alt="" style={{ width: 30, height: 30 }} />
            <span style={{ fontSize: 12, fontWeight: 600, lineHeight: 1 }}>返回</span>
          </button>
          <div style={{ fontSize: r(32), fontWeight: 700 }}>每日紅利</div>
        </div>
      </header>

      <div className="hx-scroll">
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: r(34),
            padding: `${r(10)} ${r(30)}`,
          }}
        >
          <img
            src="/static/images/rebate-listheader.png"
            alt=""
            style={{ width: '100%', height: 'auto', display: 'block' }}
          />

          {article.content ? (
            <div
              style={{
                borderRadius: r(38),
                background: '#fff',
                padding: `${r(30)} ${r(20)}`,
                fontSize: r(24),
                color: '#000',
              }}
              dangerouslySetInnerHTML={{ __html: article.content }}
            />
          ) : null}

          {list.length > 0 ? (
            <>
              <div style={{ borderRadius: r(38), background: '#fff', padding: r(20) }}>
                <div
                  style={{
                    fontFamily: 'var(--font-outfit)',
                    fontWeight: 600,
                    fontSize: r(30),
                    textAlign: 'center',
                    color: '#000',
                    paddingBottom: r(20),
                  }}
                >
                  {today}
                  <span style={{ fontSize: r(26) }}>(今日)</span>
                </div>
                <div style={{ fontSize: r(26), color: '#000' }}>
                  {list.map((item, index) => {
                    const finished = Number(item.is_finish) === 1
                    return (
                      <div
                        key={`${item.milk_subsidy_lower}-${index}`}
                        className={finished ? styles.ruleFinish : undefined}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          padding: r(26),
                          borderBottom: index + 1 !== list.length ? '1px solid #CACACA' : undefined,
                          animationDelay: `${index * -0.1}s`,
                        }}
                      >
                        <div style={{ width: r(120), fontSize: r(24) }}>
                          {`第${index + 1}階段`}
                        </div>
                        <div style={{ flex: 1, paddingLeft: r(40), fontSize: r(24) }}>
                          {`含${item.milk_subsidy_lower}${UNIT}及以上`}
                        </div>
                        <div style={{ fontFamily: 'var(--font-outfit)', fontSize: r(24) }}>
                          {`返${item.rate}%`}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
              <div style={{ textAlign: 'center', fontSize: r(26), color: '#000' }}>
                {isAll
                  ? '已完成所有階段獎勵'
                  : `距離第${currentStage}階段還差${rule?.next_grade_diff ?? 0}${UNIT}`}
              </div>
            </>
          ) : loaded ? (
            <div
              style={{
                borderRadius: r(18),
                background: '#fff',
                padding: `${r(40)} ${r(20)}`,
                textAlign: 'center',
                fontSize: r(22),
              }}
            >
              暫未開啓活動
            </div>
          ) : null}

          <div style={{ display: 'flex', alignItems: 'center', gap: r(16) }}>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: r(18),
                background: '#fff',
                padding: r(20),
              }}
            >
              <div style={{ fontSize: r(26) }}>纍計消費</div>
              <div
                style={{
                  fontFamily: 'var(--font-outfit)',
                  fontSize: r(52),
                  fontWeight: 600,
                }}
              >
                {rule?.total_price ?? 0}
              </div>
            </div>
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: r(18),
                background: '#fff',
                padding: r(20),
              }}
            >
              <div style={{ fontSize: r(26) }}>可得</div>
              <div
                style={{
                  fontFamily: 'var(--font-outfit)',
                  fontSize: r(52),
                  fontWeight: 600,
                }}
              >
                {rule?.es_price ?? 0}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!getStoredToken()) {
                setLoginOpen(true)
                return
              }
              setHistoryOpen(true)
            }}
            style={{
              appearance: 'none',
              border: 'none',
              background: 'transparent',
              paddingBottom: r(48),
              textAlign: 'center',
              fontSize: r(24),
              color: '#000',
              cursor: 'pointer',
            }}
          >
            查看歷史記錄
          </button>
        </div>
      </div>

      <RebateHistoryModal open={historyOpen} onClose={() => setHistoryOpen(false)} />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onLoggedIn={() => {
          setLoginOpen(false)
          void loadRule()
        }}
      />
    </div>
  )
}

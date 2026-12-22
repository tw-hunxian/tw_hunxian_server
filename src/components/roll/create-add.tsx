'use client'

import type { ApiResult } from '@/lib/response'
import { useEffect, useState } from 'react'
import { BagCard, type BagCardItem } from '@/components/bag/bag-card'
import { getStoredToken } from '@/components/auth/login-modal'

const r = (value: number) => `calc(${value} * var(--rpx))`

export type RollPrizePick = BagCardItem & {
  change_num: number
  selected: boolean
}

export function RollCreateAdd({
  open,
  selected,
  onClose,
  onAdd,
  onRemove,
}: {
  open: boolean
  selected: RollPrizePick[]
  onClose: () => void
  onAdd: (item: RollPrizePick) => void
  onRemove: (item: RollPrizePick) => void
}) {
  const [list, setList] = useState<RollPrizePick[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    const token = getStoredToken()
    if (!token) return
    setLoading(true)
    // 对齐旧 create-add：action=0、page_size=1000，不传 source；仅弹层打开时拉取
    void fetch('/api/client/prizeBag/lists?page=1&page_size=1000&action=0', {
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => res.json() as Promise<ApiResult<{ list: BagCardItem[] }>>)
      .then((body) => {
        const selectedMap = new Map(selected.map(it => [it.goods_id, it]))
        const items = (body.data?.list ?? []).map((item) => {
          const check = selectedMap.get(item.goods_id)
          if (check) {
            return { ...item, change_num: check.change_num, selected: true }
          }
          return { ...item, change_num: item.num, selected: false }
        })
        setList(items)
      })
      .catch(() => setList([]))
      .finally(() => setLoading(false))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅 open 时拉取，selected 用打开瞬间快照
  }, [open])

  // 弹层内勾选变化时同步列表勾选态，不重新请求赏袋
  useEffect(() => {
    if (!open) return
    const selectedMap = new Map(selected.map(it => [it.goods_id, it]))
    setList(prev => prev.map((item) => {
      const check = selectedMap.get(item.goods_id)
      if (check) return { ...item, change_num: check.change_num, selected: true }
      return { ...item, change_num: item.num, selected: false }
    }))
  }, [selected, open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/40">
      <div className="flex max-h-[85vh] flex-col bg-[#F9F9EF]" style={{ borderRadius: '16px 16px 0 0' }}>
        <div
          className="flex items-center justify-between"
          style={{ paddingLeft: r(24), paddingRight: 0, fontSize: r(24), fontWeight: 700 }}
        >
          <span>我的賞袋</span>
          <button type="button" style={{ padding: r(24) }} onClick={onClose}>✕</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto" style={{ padding: r(24), paddingTop: 0 }}>
          {list.map(item => (
            <div key={item.goods_id} style={{ paddingBottom: r(20) }}>
              <BagCard
                data={item}
                isSelect
                onToggleSelect={() => {
                  if (item.selected) onRemove(item)
                  else onAdd({ ...item, selected: true, change_num: item.change_num || item.num })
                }}
                onChangeNum={(num) => {
                  onAdd({ ...item, selected: true, change_num: num, num: item.num })
                }}
              />
            </div>
          ))}
          {loading && <div className="py-4 text-center" style={{ fontSize: r(24) }}>載入中...</div>}
          {!loading && list.length === 0 && (
            <div className="py-8 text-center" style={{ fontSize: r(26) }}>暫無數據</div>
          )}
        </div>
      </div>
    </div>
  )
}

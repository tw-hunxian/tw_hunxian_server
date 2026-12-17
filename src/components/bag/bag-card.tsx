'use client'

// 对齐旧版 configStore.platformConfig.PLATFORM_COIN 默认值；接入配置接口后再替换
const PLATFORM_COIN = '水晶'

export type BagCardItem = {
  goods_id: number
  name: string
  cover_pic: string
  recovery_price: number
  is_presale?: number
  num: number
  action_status?: number
  casing_box_id?: number
  selected?: boolean
  change_num?: number
}

export function BagCard({
  data,
  isSelect,
  onToggleSelect,
  onChangeNum,
}: {
  data: BagCardItem
  isSelect: boolean
  onToggleSelect: () => void
  onChangeNum: (num: number) => void
}) {
  const selected = !!data.selected
  const changeNum = data.change_num ?? data.num
  const max = data.num

  return (
    <div
      className={`hx-bag-card${selected ? ' is-selected' : ''}`}
      onClick={() => { if (isSelect) onToggleSelect() }}
    >
      <div className="hx-bag-card-inner">
        {isSelect && (
          <div className="hx-bag-card-check">
            <img
              src={selected ? '/static/images/bag-select.png' : '/static/images/bag-unselect.png'}
              alt=""
            />
          </div>
        )}

        <div className="hx-bag-card-cover">
          <img src={data.cover_pic || '/static/images/wish.png'} alt="" />
          {data.is_presale === 1 && <span className="hx-bag-card-presale">預售</span>}
        </div>

        <div className="hx-bag-card-body">
          <div className="hx-bag-card-name">{data.name}</div>
          <div className="hx-bag-card-meta">
            {!!data.recovery_price && (
              <div className="hx-bag-card-price">
                <span className="hx-bag-card-price-num">{data.recovery_price}</span>
                <span className="hx-bag-card-price-unit">{PLATFORM_COIN}</span>
              </div>
            )}
            <div className="hx-bag-card-qty">×{data.num}</div>
          </div>
        </div>

        {isSelect && (
          <div
            className={`hx-bag-card-stepper${selected ? ' is-show' : ''}`}
            onClick={(e) => e.stopPropagation()}
          >
            {selected && (
              <div className="hx-bag-stepper">
                <button
                  type="button"
                  className="hx-bag-stepper-btn"
                  disabled={changeNum <= 1}
                  onClick={() => onChangeNum(Math.max(1, changeNum - 1))}
                >
                  −
                </button>
                <span className="hx-bag-stepper-val">{changeNum}</span>
                <button
                  type="button"
                  className="hx-bag-stepper-btn"
                  disabled={changeNum >= max}
                  onClick={() => onChangeNum(Math.min(max, changeNum + 1))}
                >
                  +
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

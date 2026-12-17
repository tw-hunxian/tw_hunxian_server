import type { CSSProperties } from 'react'
import type { DanmuItem } from '@/types/home'

/** 与原项目 danmaku-component 的速度参数一致：每个条目约 200px，速度系数 2 */
const ITEM_WIDTH_ESTIMATE = 200
const SPEED = 2

/** 高级中奖弹幕：横向无缝滚动，列表复制两份以实现循环衔接 */
export function Danmaku({ items }: { items: DanmuItem[] }) {
  if (!items.length)
    return null

  const duration = (items.length * ITEM_WIDTH_ESTIMATE / 100) * SPEED

  return (
    <div className="hx-marquee">
      <div className="hx-marquee-track" style={{ '--dur': `${duration}s` } as CSSProperties}>
        {[0, 1].flatMap(group =>
          items.map((item, index) => (
            <div className="hx-marquee-item" key={`${group}-${index}`}>
              <div className="hx-danmu-item">
                <div className="hx-danmu-pill">
                  <div className="hx-danmu-inner">
                    <img className="hx-danmu-bg" src="/static/images/custom-danmu-bg.png" alt="" />
                    <img className="hx-danmu-avatar" src={item.avatar} alt="" />
                    <span className="whitespace-nowrap">{item.nickname}</span>
                    <span className="whitespace-nowrap">抽中了</span>
                    <img className="hx-danmu-level" src={`/static/level/level_${item.level_key}.png`} alt="" />
                    <span className="hx-danmu-spacer" />
                  </div>
                </div>
                <img className="hx-danmu-goods" src={item.goods_image} alt="" />
              </div>
            </div>
          )),
        )}
      </div>
    </div>
  )
}

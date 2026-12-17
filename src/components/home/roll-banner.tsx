'use client'

import type { RollHome } from '@/types/home'

/**
 * Roll 房入口卡片，对应 home.vue 的 Roll 房区块。
 * 点击目前只保留交互占位：跳转目标（roll 房详情）在本项目中尚未实现。
 */
export function RollBanner({ roll, unit, onClick }: { roll: RollHome, unit: string, onClick: () => void }) {
  return (
    <div className="hx-roll" onClick={onClick}>
      <img className="hx-roll-bg" src="/static/images/home-roll-bg.png" alt="" />
      <div className="hx-roll-more">
        <div className="hx-roll-more-inner">
          <img src="/static/images/home-roll-more.png" alt="更多" />
        </div>
      </div>
      <div className="hx-roll-head">
        {/* 老版：头像缺省回退封面，标题缺省回退房主昵称 */}
        <img className="hx-roll-avatar" src={roll.avatar || roll.cover_pic || ''} alt="" />
        <span className="hx-roll-title">{roll.is_official === 1 ? '官方房間' : (roll.title || roll.nickname || '')}</span>
        <span className="hx-roll-sep">|</span>
        <span className="hx-roll-hint">添加客服領取密碼</span>
      </div>
      <div className="hx-roll-list">
        <div className="hx-xscroll">
          {roll.top_list.map((item, index) => (
            <div className="hx-roll-item" key={index}>
              <div className="hx-roll-cover">
                <img src={item.cover_pic} alt="" />
              </div>
              <div className="hx-roll-price">
                <div className="hx-roll-price-inner">
                  <span className="hx-roll-price-value">{item.recovery_price}</span>
                  <span className="hx-roll-price-unit">{unit}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

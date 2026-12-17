'use client'

import Link from 'next/link'

/** 底部导航，对应 com-tabbar。原项目中抽赏、商城的 definePage 标记了 show: false，因此不显示 */
const TABS: { key: string, text: string, icon: string, activeIcon: string, href?: string }[] = [
  { key: 'home', text: '首頁', icon: '/static/tabbar/home.png', activeIcon: '/static/tabbar/homeHL.png', href: '/' },
  { key: 'benefit', text: '福利', icon: '/static/tabbar/draw.png', activeIcon: '/static/tabbar/drawHL.png', href: '/benefit' },
  { key: 'bag', text: '賞袋', icon: '/static/tabbar/bag.png', activeIcon: '/static/tabbar/bagHL.png', href: '/bag' },
  { key: 'my', text: '我的', icon: '/static/tabbar/my.png', activeIcon: '/static/tabbar/myHL.png', href: '/my' },
]

export function BottomTabbar({ active }: { active: string }) {
  return (
    <nav className="hx-tabbar">
      {TABS.map((tab) => {
        const isActive = active === tab.key
        const body = (
          <div className="hx-tab-body">
            <img className="hx-tab-icon" src={isActive ? tab.activeIcon : tab.icon} alt="" />
            <span className={`hx-tab-title ${isActive ? 'hx-tab-title--active' : ''}`}>{tab.text}</span>
          </div>
        )
        return tab.href
          ? (
              <Link key={tab.key} href={tab.href} className="hx-tab-item">
                {body}
              </Link>
            )
          : (
              <div key={tab.key} className="hx-tab-item">
                {body}
              </div>
            )
      })}
    </nav>
  )
}

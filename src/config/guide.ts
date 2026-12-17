import type { BoxMode } from '@/types/home'

export interface GuideStep {
  /** 页面锚点，对应 data-guide */
  anchor: string
  title: string
  desc: string
  /** 气泡相对锚点的位置 */
  placement: 'top' | 'bottom'
}

const buyStep: GuideStep = {
  anchor: 'buy',
  title: '購買抽獎次數',
  desc: '選擇想抽幾次，點擊後即可參與抽賞抽得越多，中高賞的機會越高',
  placement: 'top',
}

const bagStep: GuideStep = {
  anchor: 'bag',
  title: '獎品已到，快去賞袋查看',
  desc: '點擊賞袋入口，即可查看全部獲得的獎品',
  placement: 'bottom',
}

/** 各玩法的引导步骤。页面只负责标注锚点 */
export const GUIDE_STEPS: Partial<Record<BoxMode, GuideStep[]>> = {
  LIMITED: [buyStep, bagStep],
}

export function guideStorageKey(mode: BoxMode) {
  return `__GUIDE_DONE_${mode}__`
}

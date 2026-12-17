import type { ReactNode } from 'react'
import { PcShell } from '@/components/web/pc-shell'

export default function WebLayout({ children }: { children: ReactNode }) {
  return <PcShell>{children}</PcShell> // C 端页面在 PC 浏览器访问时自动套手机壳，移动端与 iframe 内直出
}

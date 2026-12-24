import { Suspense } from 'react'
import { ExhibitionDetailPage } from '@/components/exhibition/exhibition-detail-page'

export default function Page() {
  return (
    <Suspense fallback={<div className="hx-shell" style={{ minHeight: '100%' }} />}>
      <ExhibitionDetailPage />
    </Suspense>
  )
}

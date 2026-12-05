import PinCard from './PinCard.jsx'
import { AsyncBlock, EmptyState, SkeletonGrid } from './States.jsx'
import { normalizePins } from '../lib/normalize.js'
import { Image } from 'lucide-react'

export function Masonry({ pins, metaFor }) {
  return (
    <div className="masonry">
      {pins.map((p, i) => (
        <PinCard key={`${p.id}-${i}`} pin={p} meta={metaFor?.(p)} />
      ))}
    </div>
  )
}

// res: resultado de useAsync. Se normaliza automáticamente.
export default function PinGrid({ res, feature, emptyTitle, emptyText, emptyIcon, metaFor, skeletonCount = 10 }) {
  return (
    <AsyncBlock
      res={res}
      feature={feature}
      skeleton={<SkeletonGrid count={skeletonCount} />}
      empty={<EmptyState title={emptyTitle || 'No hay pines'} text={emptyText} icon={emptyIcon || Image} />}
    >
      {(data) => <Masonry pins={normalizePins(data)} metaFor={metaFor} />}
    </AsyncBlock>
  )
}

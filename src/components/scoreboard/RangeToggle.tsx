import { Segmented } from '../ui/Segmented'
import type { Range } from '../../lib/types'

export function RangeToggle({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <Segmented<Range>
      label="Time range"
      value={value}
      onChange={onChange}
      className="w-full"
      options={[
        { value: 'today', label: 'Today' },
        { value: 'week', label: 'Week' },
        { value: 'month', label: 'Month' },
        { value: 'all', label: 'Season' },
      ]}
    />
  )
}

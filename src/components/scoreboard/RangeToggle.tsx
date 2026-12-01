import { Segmented } from '../ui/Segmented'
import { useT } from '../../i18n'
import type { Range } from '../../lib/types'

export function RangeToggle({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const { t } = useT()
  return (
    <Segmented<Range>
      label={t('range.label')}
      value={value}
      onChange={onChange}
      className="w-full"
      options={[
        { value: 'today', label: t('range.today') },
        { value: 'week', label: t('range.week') },
        { value: 'month', label: t('range.month') },
        { value: 'all', label: t('range.all') },
      ]}
    />
  )
}

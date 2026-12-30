import React from 'react'
import { Calendar, Filter } from 'lucide-react'
import {
  SECTOR_PERIOD_OPTIONS,
  SectorPeriodPreset,
  PeriodBounds,
  formatShortDateFR,
} from '../../../lib/sectorDashboardMetrics'

interface SectorPeriodFilterBarProps {
  preset: SectorPeriodPreset
  onPresetChange: (preset: SectorPeriodPreset) => void
  customStart: string
  customEnd: string
  onCustomStartChange: (val: string) => void
  onCustomEndChange: (val: string) => void
  bounds: PeriodBounds
  tone?: 'light' | 'dark' | 'auto'
}

export const SectorPeriodFilterBar: React.FC<SectorPeriodFilterBarProps> = ({
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  bounds,
  tone = 'auto',
}) => {
  const isDark = tone === 'dark'

  const containerCls = isDark
    ? 'bg-slate-900/90 border border-slate-800 text-slate-200'
    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'

  const pillInactiveCls = isDark
    ? 'bg-slate-800 text-slate-300 hover:bg-slate-700 border-slate-700'
    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border-transparent'

  return (
    <div className={`rounded-2xl p-3.5 sm:p-4 shadow-sm flex flex-col gap-3 ${containerCls}`}>
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          <Filter className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <span>Période d'analyse</span>
          <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60 normal-case">
            {bounds.startStr === bounds.endStr
              ? formatShortDateFR(bounds.startStr)
              : `${formatShortDateFR(bounds.startStr)} → ${formatShortDateFR(bounds.endStr)}`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {SECTOR_PERIOD_OPTIONS.map((opt) => {
            const active = preset === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPresetChange(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : pillInactiveCls
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {preset === 'custom' && (
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="font-semibold text-slate-500 dark:text-slate-400">Du</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => onCustomStartChange(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-slate-500 dark:text-slate-400">au</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => onCustomEndChange(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white font-medium text-xs"
            />
          </div>
        </div>
      )}
    </div>
  )
}

import { useState } from 'react';
import { X } from 'lucide-react';

export function KpiCard({ title, value, subtitle, description, icon: Icon, tone = 'blue', loading = false }) {
  const [open, setOpen] = useState(false);

  const toneStyles = {
    blue: {
      card: 'border-blue-200 bg-blue-50/40',
      accent: 'bg-blue-600',
      iconBox: 'bg-blue-600 text-white shadow-xs',
      title: 'text-blue-900/70',
      value: 'text-blue-950',
    },
    green: {
      card: 'border-emerald-200 bg-emerald-50/40',
      accent: 'bg-emerald-600',
      iconBox: 'bg-emerald-600 text-white shadow-xs',
      title: 'text-emerald-900/70',
      value: 'text-emerald-950',
    },
    orange: {
      card: 'border-amber-200 bg-amber-50/40',
      accent: 'bg-amber-500',
      iconBox: 'bg-amber-500 text-white shadow-xs',
      title: 'text-amber-900/70',
      value: 'text-amber-950',
    },
    indigo: {
      card: 'border-indigo-200 bg-indigo-50/40',
      accent: 'bg-indigo-600',
      iconBox: 'bg-indigo-600 text-white shadow-xs',
      title: 'text-indigo-900/70',
      value: 'text-indigo-950',
    },
    red: {
      card: 'border-red-200 bg-red-50/40',
      accent: 'bg-red-600',
      iconBox: 'bg-red-600 text-white shadow-xs',
      title: 'text-red-900/70',
      value: 'text-red-950',
    },
    slate: {
      card: 'border-slate-200 bg-slate-50/60',
      accent: 'bg-slate-700',
      iconBox: 'bg-slate-700 text-white shadow-xs',
      title: 'text-slate-600',
      value: 'text-slate-900',
    },
  };

  const style = toneStyles[tone] || toneStyles.blue;

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs animate-pulse">
        <div className="flex items-center justify-between mb-3">
          <div className="h-3.5 bg-slate-200 rounded w-24" />
          <div className="h-10 w-10 bg-slate-200 rounded-xl" />
        </div>
        <div className="h-7 bg-slate-200 rounded w-16 mb-2" />
        <div className="h-3 bg-slate-100 rounded w-28" />
      </div>
    );
  }

  return (
    <>
      <div className={`relative overflow-hidden rounded-xl border p-5 shadow-xs transition-all hover:shadow-sm ${style.card}`}>
        <div className={`absolute top-0 left-0 right-0 h-1 ${style.accent}`} />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className={`block text-xs font-semibold uppercase tracking-wider ${style.title}`}>
              {title}
            </span>
            <div className={`mt-2 text-2xl font-bold tabular-nums ${style.value}`}>
              {value}
            </div>
            {subtitle && (
              <p className="mt-1 text-xs text-slate-600 truncate">{subtitle}</p>
            )}
          </div>
          {Icon && (
            <button
              type="button"
              onClick={() => description && setOpen(true)}
              title={description ? `Click for ${title} details` : undefined}
              className={`p-2.5 rounded-xl shrink-0 ${style.iconBox} ${
                description ? 'cursor-pointer hover:scale-105 active:scale-95 transition-transform' : 'cursor-default'
              }`}
              aria-label={`View ${title} description`}
            >
              <Icon className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {/* KPI Description Popup Modal */}
      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px] p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-[#FFFDF9] rounded-2xl border border-[#DFD6C5] shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {Icon && (
                  <div className={`p-2.5 rounded-xl shrink-0 ${style.iconBox}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <h3 className="text-base font-bold text-[#141414]">{title}</h3>
                  <p className="text-xs text-[#57534E]">{subtitle || 'KPI Metric Overview'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-lg text-[#57534E] hover:text-[#141414] hover:bg-[#EFE9DD]"
                aria-label="Close popup"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[#FAF7F2] border border-[#E7E0D3] p-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                Current Value
              </div>
              <div className="mt-1 text-2xl font-bold text-[#141414] tabular-nums">{value}</div>
            </div>

            <p className="text-sm text-[#44403C] leading-relaxed">{description}</p>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-4 py-2 rounded-lg bg-[#141414] text-[#FAF7F2] text-xs font-semibold hover:bg-[#27272A]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

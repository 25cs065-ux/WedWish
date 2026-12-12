import type { ReactNode } from 'react';
import { FlaskConical } from 'lucide-react';
import { DEMO_WEDDING_ID } from '../types/wedwish';

interface DemoDataBannerProps {
  roleLabel?: string;
  compact?: boolean;
  actions?: ReactNode;
}

export function DemoDataBanner({ roleLabel, compact = false, actions }: DemoDataBannerProps) {
  return (
    <div
      role="status"
      className={`rounded-xl border border-[#DFC7A2] bg-[#FBF4E7] text-[#3B2E1E] ${
        compact ? 'px-4 py-2.5' : 'px-4 py-3 sm:px-5 sm:py-3.5'
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <FlaskConical className="w-4 h-4 text-[#9A784C] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm font-semibold text-[#221E1C]">
              <span>Demo data</span>
              <span className="font-mono-code text-[11px] font-normal text-[#7B5F39]">
                {DEMO_WEDDING_ID}
              </span>
              {roleLabel && (
                <>
                  <span aria-hidden="true" className="text-[#C7B39B]">
                    ·
                  </span>
                  <span className="font-medium text-[#6B5436]">{roleLabel}</span>
                </>
              )}
            </div>
            <p className="mt-0.5 text-xs text-[#6B5B4A] leading-relaxed">
              All people, wedding details, Chandlo records, group gifts, and UPI transactions shown
              here are fictional sample data created for exploring WedWish.
            </p>
          </div>
        </div>
        {actions && <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div>}
      </div>
    </div>
  );
}

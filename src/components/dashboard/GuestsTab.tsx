import { useMemo, useState } from 'react';
import { Check, Copy, Search, Users } from 'lucide-react';
import type { GuestRecord } from '../../types/wedwish';

interface GuestsTabProps {
  guests: GuestRecord[];
  joinedLast7Days: number;
  guestJoinUrl: string;
  onCopyGuestUrl: () => void;
  copied: boolean;
}

export function GuestsTab({
  guests,
  joinedLast7Days,
  guestJoinUrl,
  onCopyGuestUrl,
  copied,
}: GuestsTabProps) {
  const [query, setQuery] = useState('');

  const filteredGuests = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return guests;
    return guests.filter((g) => g.guestName.toLowerCase().includes(clean));
  }, [guests, query]);

  return (
    <section className="bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#ECE3D8]">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#221E1C]">
            Registered Guests
          </h2>
          <p className="mt-1 text-sm text-[#5E544E]">
            Live roster of family and friends who have joined your celebration via QR code or
            invitation link.
          </p>
        </div>
        <button
          type="button"
          onClick={onCopyGuestUrl}
          className="min-h-[44px] px-4 rounded-xl border border-[#D8CBBF] bg-[#FAF7F2] text-sm font-medium text-[#221E1C] hover:bg-[#F2EAE0] inline-flex items-center gap-2 whitespace-nowrap self-start cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-4 h-4 text-[#2F6B48]" />
              <span>Link Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-4 h-4" />
              <span>Copy Guest Link</span>
            </>
          )}
        </button>
      </div>

      <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 gap-4 pb-5 border-b border-[#ECE3D8]">
        <div>
          <p className="text-xs text-[#7A6E66]">Total Guests</p>
          <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">{guests.length}</p>
        </div>
        <div>
          <p className="text-xs text-[#7A6E66]">Joined Last 7 Days</p>
          <p className="mt-1 text-2xl font-semibold text-[#221E1C] tabular-nums">
            {joinedLast7Days}
          </p>
        </div>
        <div className="col-span-2 sm:col-span-1">
          <p className="text-xs text-[#7A6E66]">Shareable Join URL</p>
          <p className="mt-1.5 text-xs font-mono-code text-[#5E544E] truncate">{guestJoinUrl}</p>
        </div>
      </div>

      {guests.length > 0 && (
        <div className="mt-5 relative max-w-sm">
          <Search className="w-4 h-4 text-[#8C7E75] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search guest by name…"
            className="w-full min-h-[42px] pl-10 pr-3.5 rounded-xl bg-[#FAF7F2] border border-[#DDD1C4] text-sm text-[#221E1C] focus:outline-none focus:border-[#9A784C]"
          />
        </div>
      )}

      {filteredGuests.length === 0 ? (
        <div className="mt-6 py-12 text-center px-4">
          <Users className="w-7 h-7 text-[#B69B74] mx-auto mb-3" />
          <p className="text-sm font-medium text-[#221E1C]">
            {guests.length === 0 ? 'No guests have joined yet' : 'No guests match your search'}
          </p>
          <p className="mt-1 text-xs sm:text-sm text-[#6E635C] max-w-md mx-auto">
            {guests.length === 0
              ? 'Share your Wedding QR code or invitation link with family and friends to see arrivals here in real time.'
              : 'Try a different name spelling.'}
          </p>
        </div>
      ) : (
        <ul className="mt-5 divide-y divide-[#EFE7DD] border-t border-[#ECE3D8]">
          {filteredGuests.map((guest) => {
            const joinedLabel = guest.joinedAt?.toDate
              ? new Intl.DateTimeFormat('en-IN', {
                  day: 'numeric',
                  month: 'short',
                  year: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                }).format(guest.joinedAt.toDate())
              : 'Just now';

            return (
              <li
                key={guest.guestId}
                className="py-3.5 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#221E1C] truncate">{guest.guestName}</p>
                  <p className="text-xs text-[#8C7E75]">Joined via wedding link</p>
                </div>
                <span className="text-xs text-[#7A6E66] whitespace-nowrap shrink-0 tabular-nums">
                  {joinedLabel}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

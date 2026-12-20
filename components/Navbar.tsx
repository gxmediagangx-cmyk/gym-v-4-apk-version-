'use client';

import React, { useState } from 'react';
import { WifiOff, Sparkles, Flame, Timer, Palette, Check, X, Cloud, CloudOff, RefreshCw, LogIn } from 'lucide-react';
import { useOnlineStatus } from '@/hooks/use-online';
import { useMounted } from '@/hooks/use-mounted';
import { PWAInstallButton } from './PWAInstallButton';
import { AppThemeId } from '@/lib/types';
import { APP_THEMES } from '@/lib/themes';
import { soundManager } from '@/lib/sound';
import { withBasePath } from '@/lib/asset-path';
import type { CloudSyncState } from '@/lib/firebase-sync-helpers';

interface NavbarProps {
  onOpenAIExport: () => void;
  onOpenTimer?: () => void;
  streakDays?: number;
  activeDaysLast7?: number;
  exerciseResetTriggered?: boolean;
  exerciseStreakWeeks?: number;
  exerciseStreakSessions?: number;
  onOpenStreaks?: () => void;
  activeSessionDuration?: string;
  currentThemeId?: AppThemeId;
  onSelectTheme?: (themeId: AppThemeId) => void;
  syncState?: CloudSyncState;
  isSignedIn?: boolean;
  authReady?: boolean;
  userEmail?: string | null;
  onOpenCloudSync?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenAIExport,
  onOpenTimer,
  streakDays = 0,
  activeDaysLast7,
  exerciseResetTriggered = false,
  exerciseStreakWeeks = 0,
  exerciseStreakSessions = 0,
  onOpenStreaks,
  activeSessionDuration,
  currentThemeId = 'gold',
  onSelectTheme,
  syncState,
  isSignedIn = false,
  authReady = true,
  userEmail,
  onOpenCloudSync,
}) => {
  const isOnline = useOnlineStatus();
  const mounted = useMounted();
  const [isThemeMenuOpen, setIsThemeMenuOpen] = useState(false);
  const [vibeFilter, setVibeFilter] = useState<'all' | 'cyber' | 'tactical' | 'royale'>('all');

  const pendingCount = syncState?.pendingCount ?? 0;
  const isSyncing = syncState?.status === 'syncing';
  const isOfflineWithPending = (!isOnline || syncState?.status === 'offline') && pendingCount > 0;

  return (
    <header className="sticky top-0 z-40 h-[54px] border-b border-white/[0.06] bg-[#0b0b0e]/95 backdrop-blur-2xl">
      <div className="mx-auto flex h-full max-w-[430px] items-center justify-between gap-1.5 px-3 relative">
        {/* Brand & Personal Signature */}
        <div className="flex items-center gap-2 min-w-0 flex-1 pr-0.5">
          <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full overflow-hidden bg-[#16161c] border border-[#d4b26f]/40 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={withBasePath('/app-avatar.jpg')}
              alt="Osama The Best"
              className="h-full w-full object-cover object-top"
              referrerPolicy="no-referrer"
            />
          </div>

          <div className="min-w-0 flex-1 overflow-hidden">
            <div suppressHydrationWarning className="flex items-center gap-1.5 min-w-0">
              <span className="truncate text-[13px] sm:text-[15px] font-extrabold tracking-tight text-white leading-none">
                Osama the best
              </span>

              {mounted && !isOnline && (
                <span className="flex items-center gap-1 rounded bg-[#d4b26f]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#d4b26f] shrink-0">
                  <WifiOff className="w-2.5 h-2.5" />
                  {pendingCount > 0 ? `${pendingCount} QUEUED` : 'OFFLINE'}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400 mt-1 min-w-0">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  onOpenStreaks?.();
                }}
                className={`flex items-center gap-1 font-semibold min-w-0 truncate rounded-md px-1 -ml-1 py-0.5 transition active:scale-95 cursor-pointer touch-manipulation ${
                  exerciseResetTriggered
                    ? 'text-amber-300 hover:bg-amber-500/10'
                    : 'text-[#d4b26f] hover:bg-[#d4b26f]/10'
                }`}
                title={
                  exerciseResetTriggered
                    ? 'Exercise streak reset after 7+ days without Gym or Boxing — tap to view Streaks & Graph'
                    : activeDaysLast7 !== undefined
                    ? `${streakDays}d active streak • ${activeDaysLast7}/7 active days this week — tap to view Streaks & Graph`
                    : `${streakDays}d Streak — tap to view Streaks & Graph`
                }
                aria-label="Open Streaks and Activity Graph"
              >
                <Flame
                  className={`w-3 h-3 stroke-none shrink-0 ${
                    exerciseResetTriggered ? 'fill-amber-400' : 'fill-[#d4b26f]'
                  }`}
                />
                <span className="truncate tabular-nums">
                  {exerciseResetTriggered
                    ? 'Reset (7d+)'
                    : streakDays > 0
                    ? `${streakDays}d Streak`
                    : exerciseStreakSessions > 0
                    ? `${exerciseStreakWeeks > 0 ? `${exerciseStreakWeeks}w` : `${exerciseStreakSessions}x`} Streak`
                    : activeDaysLast7 !== undefined && activeDaysLast7 > 0
                    ? `${activeDaysLast7}/7d Active`
                    : 'Ready Today'}
                </span>
              </button>
              {activeSessionDuration && (
                <>
                  <span className="text-zinc-600 shrink-0">·</span>
                  <span suppressHydrationWarning className="font-mono text-zinc-200 font-semibold shrink-0">{activeSessionDuration}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Actions (Compact so they never collide with Osama brand on mobile) */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Cloud Sync / Sign-In Indicator */}
          {onOpenCloudSync && (
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                onOpenCloudSync();
              }}
              className={`relative flex h-8 items-center justify-center rounded-xl border active:scale-95 transition touch-manipulation cursor-pointer ${
                isSignedIn
                  ? isOfflineWithPending
                    ? 'w-8 border-amber-500/45 bg-amber-500/15 text-amber-300'
                    : 'w-8 border-emerald-500/45 bg-emerald-500/10 text-emerald-400 hover:border-emerald-400/70'
                  : authReady
                  ? 'gap-1 px-2 border-amber-400/55 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                  : 'w-8 border-white/15 bg-[#16161c] text-zinc-400'
              }`}
              title={
                !isSignedIn
                  ? 'Not signed in to Firebase — tap to sign in'
                  : isSyncing
                  ? `Syncing (${userEmail || 'Signed in'})...`
                  : isOfflineWithPending
                  ? `Signed in (${userEmail || 'Account'}) • ${pendingCount} changes waiting for Wi-Fi`
                  : `Signed in to Firebase as ${userEmail || 'your account'}`
              }
              aria-label={isSignedIn ? `Signed in as ${userEmail || 'account'}` : 'Sign in to Firebase Cloud Sync'}
            >
              {isSignedIn ? (
                <>
                  {isSyncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#d4b26f]" />
                  ) : isOfflineWithPending ? (
                    <CloudOff className="w-3.5 h-3.5" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5" />
                  )}
                  {pendingCount > 0 ? (
                    <span className="absolute -top-1 -right-1 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-black text-black">
                      {pendingCount}
                    </span>
                  ) : (
                    <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#0b0b0e]" />
                  )}
                </>
              ) : authReady ? (
                <>
                  <LogIn className="w-3 h-3 shrink-0 stroke-[2.5]" />
                  <span className="text-[10px] font-black uppercase tracking-wide whitespace-nowrap">Sign In</span>
                </>
              ) : (
                <Cloud className="w-3.5 h-3.5 animate-pulse" />
              )}
            </button>
          )}

          {/* Quick Theme Picker Button */}
          {onSelectTheme && (
            <button
              type="button"
              onClick={() => {
                soundManager.playClickPop();
                setIsThemeMenuOpen(!isThemeMenuOpen);
              }}
              className={`flex h-8 w-8 items-center justify-center rounded-xl border active:scale-95 transition touch-manipulation cursor-pointer ${
                isThemeMenuOpen
                  ? 'border-[#d4b26f] bg-[#d4b26f]/20 text-[#eed891] shadow-sm'
                  : 'border-white/15 bg-[#16161c] text-[#d4b26f] hover:border-[#d4b26f]/50'
              }`}
              title="Switch UI Color Theme"
              aria-label="Switch UI Color Theme"
              aria-expanded={isThemeMenuOpen}
            >
              <Palette className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {/* Quick Rest Timer Trigger Button */}
          {onOpenTimer && (
            <button
              type="button"
              onClick={onOpenTimer}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-[#16161c] text-zinc-200 hover:text-white hover:border-[#d4b26f]/50 active:scale-95 transition touch-manipulation cursor-pointer"
              title="Open Rest Timer Console"
              aria-label="Open Rest Timer Console"
            >
              <Timer className="w-3.5 h-3.5 text-[#d4b26f] shrink-0" />
            </button>
          )}

          {/* AI Export Tool */}
          <button
            type="button"
            onClick={onOpenAIExport}
            className="flex h-8 items-center gap-1 whitespace-nowrap rounded-xl border border-[#d4b26f]/35 bg-[#16161c] px-2 text-[11px] font-bold text-[#eed891] hover:bg-[#d4b26f]/10 hover:border-[#d4b26f]/50 active:scale-95 transition touch-manipulation cursor-pointer"
            title="Copy or download daily training report"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#d4b26f] shrink-0" />
            <span>Report</span>
          </button>

          {/* PWA Install */}
          <PWAInstallButton compact />
        </div>

        {/* Floating Theme Dropdown (Bounded to container so it NEVER clips on mobile screens) */}
        {isThemeMenuOpen && onSelectTheme && (
          <>
            <div
              className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[2px]"
              onClick={() => setIsThemeMenuOpen(false)}
            />
            <div className="absolute left-3.5 right-3.5 top-full mt-2 z-50 max-w-[340px] mx-auto rounded-2xl border border-white/15 bg-[#14141a]/98 backdrop-blur-xl p-3.5 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
              <div className="flex items-center justify-between mb-2 px-1">
                <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#d4b26f]">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Color Themes ({APP_THEMES.length})</span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsThemeMenuOpen(false)}
                  className="h-6 w-6 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition cursor-pointer"
                  title="Close theme picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Vibe Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar mb-2.5 pb-0.5">
                {[
                  { id: 'all', label: `All (${APP_THEMES.length})` },
                  { id: 'cyber', label: '⚡ Cyber (3)' },
                  { id: 'tactical', label: '🛡️ Tactical (3)' },
                  { id: 'royale', label: '👑 Royale (4)' },
                ].map((tab) => {
                  const isTabActive = vibeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        soundManager.playClickPop();
                        setVibeFilter(tab.id as typeof vibeFilter);
                      }}
                      className={`whitespace-nowrap rounded-lg px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider transition cursor-pointer ${
                        isTabActive
                          ? 'bg-[#d4b26f] text-black shadow-sm'
                          : 'bg-white/[0.05] text-zinc-400 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2 max-h-72 overflow-y-auto no-scrollbar">
                {APP_THEMES.filter((theme) => {
                  if (vibeFilter === 'cyber') return theme.vibe === 'Cyber & Neon';
                  if (vibeFilter === 'tactical') return theme.vibe === 'Tactical & Earth';
                  if (vibeFilter === 'royale') return theme.vibe === 'Royale & Luxury' || theme.vibe === 'Cosmic & Void';
                  return true;
                }).map((theme) => {
                  const isActive = currentThemeId === theme.id;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      onClick={() => {
                        soundManager.playClickPop();
                        onSelectTheme(theme.id);
                        setIsThemeMenuOpen(false);
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                        isActive
                          ? 'border-[#d4b26f] bg-[#d4b26f]/15 text-white font-bold shadow-sm'
                          : 'border-white/[0.08] bg-black/40 text-zinc-300 hover:bg-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/20 flex items-center justify-center shadow-inner"
                        style={{ backgroundColor: theme.accent }}
                      >
                        {isActive && <Check className="w-2.5 h-2.5 text-black stroke-[3.5]" />}
                      </span>
                      <div className="min-w-0 flex-1 truncate">
                        <div className="truncate text-xs font-semibold">{theme.name.split(' ')[1] || theme.name}</div>
                        {theme.vibe && vibeFilter === 'all' && (
                          <div className="text-[9px] text-zinc-500 truncate -mt-0.5">{theme.vibe.split(' ')[0]}</div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>
    </header>
  );
};

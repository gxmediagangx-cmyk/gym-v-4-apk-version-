'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  AppSettings,
  BoxingWorkout,
  CompletedBoxingLog,
  CompletedNutritionLog,
  CompletedRoutineLog,
  WorkoutSystem,
  MealSystem,
  WalkingSession,
  CompletedSessionLog,
} from '@/lib/types';
import { localDb } from '@/lib/storage';
import {
  Zap,
  Download,
  Upload,
  Check,
  ShieldCheck,
  Cloud,
  CloudOff,
  Palette,
  AlertTriangle,
  Lock,
  Copy,
  RefreshCw,
  LogIn,
  LogOut,
  RotateCcw,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  X,
} from 'lucide-react';
import { soundManager } from '@/lib/sound';
import { APP_THEMES } from '@/lib/themes';
import { AppThemeId } from '@/lib/types';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { copyTextToClipboard } from '@/lib/export-ai';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { useOnlineStatus } from '@/hooks/use-online';
import type { CloudSyncState } from '@/lib/firebase-sync-helpers';

interface SettingsViewProps {
  settings: AppSettings;
  workoutSystems: WorkoutSystem[];
  mealSystems: MealSystem[];
  walkingSessions: WalkingSession[];
  workoutLogs: CompletedSessionLog[];
  boxingWorkouts?: BoxingWorkout[];
  boxingLogs?: CompletedBoxingLog[];
  nutritionLogs?: CompletedNutritionLog[];
  routineLogs?: CompletedRoutineLog[];
  onUpdateSettings: (updated: AppSettings) => void;
  onRestoreFullData: () => void | Promise<void>;
  syncState?: CloudSyncState;
  onSyncNow?: () => Promise<boolean>;
  onRestoreFromCloud?: () => Promise<boolean>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  workoutSystems,
  mealSystems,
  walkingSessions,
  workoutLogs,
  boxingWorkouts,
  boxingLogs,
  nutritionLogs,
  routineLogs,
  onUpdateSettings,
  onRestoreFullData,
  syncState,
  onSyncNow,
  onRestoreFromCloud,
}) => {
  const {
    user,
    hasPasswordProvider,
    hasGoogleProvider,
    openAuthModal,
    logOut,
    linkPasswordToCurrentUser,
    changePasswordForCurrentUser,
    sendPasswordReset,
  } = useFirebaseAuth();
  const isOnline = useOnlineStatus();
  const [formData, setFormData] = useState<AppSettings>(settings);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [cloudActionMsg, setCloudActionMsg] = useState<string | null>(null);
  const [isCloudActionBusy, setIsCloudActionBusy] = useState(false);
  const [showPasswordForm, setShowPasswordForm] = useState(false);
  const [showPasswordText, setShowPasswordText] = useState(false);
  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwFeedback, setPwFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [isPersisted, setIsPersisted] = useState<boolean | null>(null);
  const [settingsVibeFilter, setSettingsVibeFilter] = useState<'all' | 'cyber' | 'tactical' | 'royale'>('all');
  const [pendingBackupImport, setPendingBackupImport] = useState<{
    fileName: string;
    jsonText: string;
    summary: NonNullable<ReturnType<typeof localDb.inspectBackupSummary>>;
  } | null>(null);
  const [importScope, setImportScope] = useState({
    includeWorkouts: true,
    includeBoxing: true,
    includeNutrition: false,
    includeRoutinesAndWalks: true,
    includeSettings: true,
  });
  const [isImportingBackup, setIsImportingBackup] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [prevSettings, setPrevSettings] = useState<AppSettings>(settings);
  if (settings !== prevSettings) {
    setPrevSettings(settings);
    setFormData(settings);
  }

  useEffect(() => {
    localDb.isStoragePersisted().then((persisted) => {
      setIsPersisted(persisted);
    });
  }, []);

  const handleLockStorage = async () => {
    const granted = await localDb.requestPersistentStorage();
    setIsPersisted(granted);
    if (granted) {
      soundManager.playOverloadLevelUp();
    } else {
      soundManager.playClickPop();
    }
  };

  const handlePasswordSubmit = async () => {
    setPwFeedback(null);
    if (newPw.length < 6) {
      setPwFeedback({ ok: false, text: 'Password must be at least 6 characters.' });
      return;
    }
    if (newPw !== confirmPw) {
      setPwFeedback({ ok: false, text: 'Passwords do not match.' });
      return;
    }

    setPwBusy(true);
    try {
      const res = hasPasswordProvider
        ? await changePasswordForCurrentUser(currentPw, newPw)
        : await linkPasswordToCurrentUser(newPw);
      setPwFeedback({ ok: res.ok, text: res.message });
      if (res.ok) {
        soundManager.playOverloadLevelUp();
        setCurrentPw('');
        setNewPw('');
        setConfirmPw('');
        setShowPasswordForm(false);
      } else {
        soundManager.playClickPop();
      }
    } finally {
      setPwBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user?.email) return;
    setPwBusy(true);
    setPwFeedback(null);
    try {
      const ok = await sendPasswordReset(user.email);
      setPwFeedback(
        ok
          ? {
              ok: true,
              text: `Reset link sent to ${user.email}. Open it once to set your password.`,
            }
          : {
              ok: false,
              text: 'Could not send reset email right now. Check your connection or try again.',
            }
      );
      soundManager.playClickPop();
    } finally {
      setPwBusy(false);
    }
  };

  const isTimerEnabled = formData.restTimerEnabled !== false;

  const handleToggleTimerEnabled = (enabled: boolean) => {
    const next = { ...formData, restTimerEnabled: enabled };
    setFormData(next);
    onUpdateSettings(next);
    soundManager.playClickPop();
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings(formData);
    soundManager.playClickPop();
    setSavedSuccess(true);
    setTimeout(() => setSavedSuccess(false), 2000);
  };

  const [backupCopied, setBackupCopied] = useState(false);

  const stampLastBackup = () => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('osama_last_backup_at', new Date().toISOString());
      } catch {
        // ignore
      }
    }
  };

  const handleExportBackup = async () => {
    const dailyRoutines = await localDb.loadDailyRoutines();
    localDb.exportFullBackup({
      settings: formData,
      workoutSystems,
      mealSystems,
      walkingSessions,
      workoutLogs,
      boxingWorkouts,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      dailyRoutines,
    });
    stampLastBackup();
    soundManager.playClickPop();
  };

  const handleCopyBackup = async () => {
    const dailyRoutines = await localDb.loadDailyRoutines();
    const jsonStr = localDb.getBackupJSONString({
      settings: formData,
      workoutSystems,
      mealSystems,
      walkingSessions,
      workoutLogs,
      boxingWorkouts,
      boxingLogs,
      nutritionLogs,
      routineLogs,
      dailyRoutines,
    });
    const success = await copyTextToClipboard(jsonStr);
    if (success) {
      stampLastBackup();
      soundManager.playClickPop();
      setBackupCopied(true);
      setTimeout(() => setBackupCopied(false), 2500);
    }
  };


  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const summary = localDb.inspectBackupSummary(text);
      if (!summary) {
        setImportStatus('Invalid JSON backup file.');
        return;
      }
      soundManager.playClickPop();
      setImportStatus(null);
      setImportScope({
        includeWorkouts: summary.workoutSystemsCount > 0 || summary.workoutLogsCount > 0,
        includeBoxing: summary.boxingWorkoutsCount > 0 || summary.boxingLogsCount > 0,
        // Default Nutrition unchecked when Gym/Boxing data is present so old meal plans don't overwrite the updated Nutrition board
        includeNutrition:
          summary.workoutSystemsCount === 0 &&
          summary.workoutLogsCount === 0 &&
          summary.boxingWorkoutsCount === 0 &&
          summary.boxingLogsCount === 0 &&
          (summary.mealSystemsCount > 0 || summary.nutritionLogsCount > 0),
        includeRoutinesAndWalks:
          summary.walkingSessionsCount > 0 ||
          summary.dailyRoutinesCount > 0 ||
          summary.routineLogsCount > 0,
        includeSettings: summary.hasSettings,
      });
      setPendingBackupImport({
        fileName: file.name,
        jsonText: text,
        summary,
      });
    } catch {
      setImportStatus('Error reading file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleConfirmSelectiveImport = async () => {
    if (!pendingBackupImport) return;
    setIsImportingBackup(true);
    try {
      const success = await localDb.importFullBackup(pendingBackupImport.jsonText, importScope);
      if (success) {
        soundManager.playOverloadLevelUp();
        const skippedParts: string[] = [];
        if (!importScope.includeNutrition) skippedParts.push('Nutrition preserved');
        if (!importScope.includeSettings) skippedParts.push('Settings preserved');
        const note = skippedParts.length > 0 ? ` (${skippedParts.join(', ')})` : '';
        setImportStatus(
          user
            ? `Backup restored locally${note} and queued for Cloud Sync!`
            : `Backup restored successfully${note}!`
        );
        setPendingBackupImport(null);
        await onRestoreFullData();
      } else {
        setImportStatus('Invalid backup file.');
      }
    } finally {
      setIsImportingBackup(false);
    }
  };

  const handleManualSyncNow = async () => {
    if (!onSyncNow) return;
    setIsCloudActionBusy(true);
    setCloudActionMsg(null);
    soundManager.playClickPop();
    try {
      const ok = await onSyncNow();
      setCloudActionMsg(ok ? 'Synced cleanly to cloud.' : 'Offline — changes stay queued until Wi-Fi returns.');
    } finally {
      setIsCloudActionBusy(false);
    }
  };

  const handleManualRestoreCloud = async () => {
    if (!onRestoreFromCloud) return;
    setIsCloudActionBusy(true);
    setCloudActionMsg(null);
    soundManager.playClickPop();
    try {
      const ok = await onRestoreFromCloud();
      if (ok) {
        soundManager.playOverloadLevelUp();
        setCloudActionMsg('Restored latest snapshot from Firebase Cloud!');
      } else {
        setCloudActionMsg('No cloud data found yet or currently offline.');
      }
    } finally {
      setIsCloudActionBusy(false);
    }
  };

  const formatSyncTime = (iso?: string | null) => {
    if (!iso) return null;
    try {
      return new Date(iso).toLocaleString([], {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return null;
    }
  };

  const pendingCount = syncState?.pendingCount ?? 0;
  const formattedSyncTime = formatSyncTime(syncState?.lastSyncedAt);

  const handleSelectTheme = (themeId: AppThemeId) => {
    const next = { ...formData, themeId };
    setFormData(next);
    onUpdateSettings(next);
    soundManager.playClickPop();
  };

  return (
    <div className="space-y-4 pb-32">
      {/* Download to Phone (PWA) Card */}
      <PWAInstallButton variant="card" />

      {/* Multi-User Cloud Sync & Account Card */}
      <div className="rounded-2xl border border-[#d4b26f]/30 bg-[#121217] p-4 shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
                user
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                  : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
              }`}
            >
              {!isOnline || (syncState?.status === 'offline' && pendingCount > 0) ? (
                <CloudOff className="w-5 h-5" />
              ) : (
                <Cloud className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h4 className="text-xs font-black uppercase tracking-wider text-[#d4b26f]">
                  Cloud Sync &amp; Account
                </h4>
                {user ? (
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-500/35 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-emerald-300">
                    Signed In
                  </span>
                ) : (
                  <span className="rounded-md bg-amber-500/15 border border-amber-500/35 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-300">
                    Not Signed In
                  </span>
                )}
              </div>
              {user ? (
                <p className="text-xs font-semibold text-white truncate mt-0.5">
                  {user.displayName || user.email || 'Firebase Account'}
                </p>
              ) : (
                <p className="text-xs text-amber-200/80 mt-0.5">
                  Local device only — sign in so you never lose exercises
                </p>
              )}
            </div>
          </div>

          {user ? (
            <button
              type="button"
              onClick={() => void logOut()}
              className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#181820] px-2.5 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white hover:border-red-500/40 transition cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={openAuthModal}
              className="flex items-center gap-1.5 rounded-xl bg-[#d4b26f] px-3 py-1.5 text-[11px] font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer shrink-0"
            >
              <LogIn className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>Sign In</span>
            </button>
          )}
        </div>

        {user ? (
          <>
            {/* Explicit Signed-In Email Box */}
            <div className="rounded-xl bg-zinc-950/90 border border-emerald-500/20 px-3 py-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Mail className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                    Signed-In Email
                  </div>
                  <div className="text-xs font-bold text-white break-all">
                    {user.email || 'No email attached to account'}
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-lg bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold text-zinc-300">
                {hasGoogleProvider && hasPasswordProvider
                  ? 'Google + Password'
                  : hasGoogleProvider
                  ? 'Google'
                  : 'Email'}
              </span>
            </div>
            <div className="rounded-xl bg-zinc-950 border border-white/[0.06] px-3 py-2.5 flex items-center justify-between gap-2 text-xs">
              {syncState?.status === 'syncing' || isCloudActionBusy ? (
                <div className="flex items-center gap-2 text-[#eed891] font-semibold">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#d4b26f] shrink-0" />
                  <span>Syncing...</span>
                </div>
              ) : !isOnline || syncState?.status === 'offline' ? (
                <div className="flex items-center gap-2 text-amber-300 font-semibold">
                  <CloudOff className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {pendingCount > 0
                      ? `Offline (${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'} waiting for Wi-Fi)`
                      : 'Offline — edits save locally first'}
                  </span>
                </div>
              ) : pendingCount > 0 ? (
                <div className="flex items-center gap-2 text-amber-300 font-semibold">
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  <span>{pendingCount} changes queued for sync</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                  <Check className="w-3.5 h-3.5 stroke-[3] shrink-0" />
                  <span>
                    {formattedSyncTime
                      ? `Synced to Cloud (${formattedSyncTime})`
                      : 'Synced to Cloud'}
                  </span>
                </div>
              )}
            </div>

            {syncState?.lastError && (
              <div className="rounded-xl bg-red-500/10 border border-red-500/25 px-3 py-2 text-[11px] text-red-300 break-words">
                {syncState.lastError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isCloudActionBusy}
                onClick={handleManualSyncNow}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-2.5 px-3 text-xs font-bold text-zinc-100 hover:border-[#d4b26f]/50 active:scale-95 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#d4b26f] ${isCloudActionBusy ? 'animate-spin' : ''}`} />
                <span>Sync Now</span>
              </button>

              <button
                type="button"
                disabled={isCloudActionBusy || !isOnline}
                onClick={handleManualRestoreCloud}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-2.5 px-3 text-xs font-bold text-zinc-100 hover:border-[#eed891]/50 active:scale-95 transition cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5 text-[#eed891]" />
                <span>Restore from Cloud</span>
              </button>
            </div>

            {cloudActionMsg && (
              <div className="text-[11px] font-semibold text-[#eed891] text-center">
                {cloudActionMsg}
              </div>
            )}

            {/* Account Password for Signing In on Other Phones */}
            {user.email && (
              <div className="rounded-xl border border-white/[0.08] bg-zinc-950/80 p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                        hasPasswordProvider
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                          : 'bg-[#d4b26f]/15 border-[#d4b26f]/30 text-[#d4b26f]'
                      }`}
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[11px] font-black uppercase tracking-wider text-white">
                        {hasPasswordProvider
                          ? 'Password Login Ready'
                          : 'Set Password for Other Phones'}
                      </div>
                      <p className="text-[10px] text-zinc-400 leading-snug mt-0.5">
                        {hasPasswordProvider
                          ? 'Sign in anywhere by typing your email + password (no Google login needed on that phone).'
                          : 'Add a password to this Google account so you can log in on another phone with just email + password.'}
                      </p>
                    </div>
                  </div>
                  {hasPasswordProvider && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowPasswordForm((prev) => !prev);
                        setPwFeedback(null);
                      }}
                      className="shrink-0 rounded-lg border border-white/10 bg-[#181820] px-2 py-1 text-[10px] font-bold text-[#eed891] hover:border-[#d4b26f]/50 transition cursor-pointer"
                    >
                      {showPasswordForm ? 'Close' : 'Change'}
                    </button>
                  )}
                </div>

                {(!hasPasswordProvider || showPasswordForm) && (
                  <div className="space-y-2 pt-1">
                    {hasPasswordProvider && (
                      <input
                        type={showPasswordText ? 'text' : 'password'}
                        value={currentPw}
                        onChange={(e) => setCurrentPw(e.target.value)}
                        placeholder="Current password (if asked)"
                        autoComplete="current-password"
                        className="w-full rounded-lg border border-white/10 bg-[#121217] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none"
                      />
                    )}
                    <div className="relative">
                      <input
                        type={showPasswordText ? 'text' : 'password'}
                        value={newPw}
                        onChange={(e) => setNewPw(e.target.value)}
                        placeholder={
                          hasPasswordProvider
                            ? 'New password (min 6 characters)'
                            : 'Create password (min 6 characters)'
                        }
                        autoComplete="new-password"
                        className="w-full rounded-lg border border-white/10 bg-[#121217] pl-3 pr-9 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPasswordText((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white cursor-pointer"
                        aria-label={showPasswordText ? 'Hide password' : 'Show password'}
                      >
                        {showPasswordText ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <input
                      type={showPasswordText ? 'text' : 'password'}
                      value={confirmPw}
                      onChange={(e) => setConfirmPw(e.target.value)}
                      placeholder="Confirm password"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-white/10 bg-[#121217] px-3 py-2 text-xs text-white placeholder-zinc-500 focus:border-[#d4b26f] focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={pwBusy || !isOnline}
                        onClick={() => void handlePasswordSubmit()}
                        className="flex-1 rounded-lg bg-[#d4b26f] hover:bg-[#e2c487] py-2 px-3 text-[11px] font-black uppercase text-black transition cursor-pointer disabled:opacity-50"
                      >
                        {pwBusy
                          ? 'Saving...'
                          : hasPasswordProvider
                          ? 'Update Password'
                          : 'Save Password'}
                      </button>
                      <button
                        type="button"
                        disabled={pwBusy || !isOnline}
                        onClick={() => void handleSendPasswordReset()}
                        className="rounded-lg border border-white/10 bg-[#181820] hover:border-white/25 py-2 px-2.5 text-[10px] font-bold text-zinc-300 hover:text-white transition cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        Send Reset Email
                      </button>
                    </div>
                  </div>
                )}

                {pwFeedback && (
                  <div
                    className={`rounded-lg px-2.5 py-2 text-[11px] font-semibold leading-snug ${
                      pwFeedback.ok
                        ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-300'
                        : 'bg-amber-500/10 border border-amber-500/25 text-amber-200'
                    }`}
                  >
                    {pwFeedback.text}
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 px-3 py-2.5 text-[11px] text-amber-200/90 leading-relaxed">
            Your splits, weights, logs, and notes are currently stored only on this browser or phone. Sign in with Google or Email &amp; Password to back everything up automatically to Firebase Cloud.
          </div>
        )}
      </div>

      <form onSubmit={handleSave} className="space-y-4">
        {/* UI Color Themes & Appearance Card (26 Themes across Vibes) */}
        <div className="rounded-2xl border border-[#d4b26f]/30 bg-[#121217] p-4 shadow-sm">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#d4b26f]">
              <Palette className="w-4 h-4 stroke-[2.5]" />
              <span>UI Color Themes ({APP_THEMES.length} Styles)</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">Instant Switch</span>
          </div>
          <p className="text-xs text-zinc-400 mb-3">
            Tap any theme below to change the whole app aesthetic. 10 new vibe styles included!
          </p>

          {/* Vibe Tabs */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar mb-3 pb-0.5">
            {[
              { id: 'all', label: `All (${APP_THEMES.length})` },
              { id: 'cyber', label: '⚡ Cyber (3 New)' },
              { id: 'tactical', label: '🛡️ Tactical (3 New)' },
              { id: 'royale', label: '👑 Royale (4 New)' },
            ].map((tab) => {
              const isTabActive = settingsVibeFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    soundManager.playClickPop();
                    setSettingsVibeFilter(tab.id as typeof settingsVibeFilter);
                  }}
                  className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wider transition cursor-pointer ${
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

          <div className="grid grid-cols-2 gap-2 max-h-96 overflow-y-auto no-scrollbar">
            {APP_THEMES.filter((theme) => {
              if (settingsVibeFilter === 'cyber') return theme.vibe === 'Cyber & Neon';
              if (settingsVibeFilter === 'tactical') return theme.vibe === 'Tactical & Earth';
              if (settingsVibeFilter === 'royale') return theme.vibe === 'Royale & Luxury' || theme.vibe === 'Cosmic & Void';
              return true;
            }).map((theme) => {
              const isSelected = (formData.themeId || 'gold') === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => handleSelectTheme(theme.id)}
                  className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition active:scale-[0.98] cursor-pointer ${
                    isSelected
                      ? 'border-[#d4b26f] bg-[#d4b26f]/15 shadow-sm'
                      : 'border-white/[0.07] bg-[#181820] hover:border-white/20'
                  }`}
                >
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/20 shadow-inner"
                    style={{
                      background: `linear-gradient(135deg, ${theme.accentLight}, ${theme.accent})`,
                    }}
                  >
                    {isSelected && <Check className="w-4 h-4 text-black stroke-[3]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-extrabold text-white truncate">
                      {theme.name}
                    </div>
                    <div className="text-[10px] text-zinc-400 truncate">
                      {theme.vibe ? `${theme.vibe} · ${theme.subtitle}` : theme.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Profile Card */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
          <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f] mb-3">
            Profile & Units
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-zinc-300">User Name</label>
              <input
                type="text"
                value={formData.userName}
                onChange={(e) => setFormData({ ...formData, userName: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-base font-bold text-white focus:outline-none focus:border-[#d4b26f]"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-zinc-300">Weight Unit</label>
              <select
                value={formData.weightUnit}
                onChange={(e) =>
                  setFormData({ ...formData, weightUnit: e.target.value as 'kg' | 'lbs' })
                }
                className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-base font-bold text-white focus:outline-none focus:border-[#d4b26f]"
              >
                <option value="kg">Kilograms (kg)</option>
                <option value="lbs">Pounds (lbs)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Smart Progressive Overload Engine */}
        <div className="rounded-2xl border border-[#d4b26f]/25 bg-[#121217] p-4 shadow-sm">
          <div className="flex items-center gap-1.5 text-xs font-black uppercase tracking-wider text-[#d4b26f] mb-1">
            <Zap className="w-4 h-4 stroke-[2.8]" />
            <span>Progressive Overload Rules</span>
          </div>
          <p className="text-xs text-zinc-400 mb-3">
            Steps up reps automatically until reaching ceiling, then prompts the weight jump
          </p>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <label className="text-xs font-bold uppercase text-zinc-300">Rep Step</label>
              <input
                type="number"
                min="1"
                max="10"
                value={formData.overloadRepStep}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    overloadRepStep: parseInt(e.target.value) || 2,
                  })
                }
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-center font-mono text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
              <span className="text-xs text-zinc-400 mt-1 block text-center">+{formData.overloadRepStep} reps</span>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-zinc-300">Ceiling (Max)</label>
              <input
                type="number"
                min="4"
                max="30"
                value={formData.overloadRepCeiling}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    overloadRepCeiling: parseInt(e.target.value) || 12,
                  })
                }
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-center font-mono text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
              <span className="text-xs text-zinc-400 mt-1 block text-center">max {formData.overloadRepCeiling}r</span>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-zinc-300">Reset Floor</label>
              <input
                type="number"
                min="1"
                max="20"
                value={formData.overloadRepFloor}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    overloadRepFloor: parseInt(e.target.value) || 8,
                  })
                }
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-center font-mono text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
              <span className="text-xs text-zinc-400 mt-1 block text-center">reset to {formData.overloadRepFloor}r</span>
            </div>

            <div>
              <label className="text-xs font-bold uppercase text-zinc-300">Weight Step</label>
              <input
                type="number"
                step="0.5"
                min="0.5"
                max="25"
                value={formData.overloadWeightStep}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    overloadWeightStep: parseFloat(e.target.value) || 2.5,
                  })
                }
                className="mt-1 w-full rounded-xl border border-white/10 bg-zinc-950 p-2.5 text-center font-mono text-base font-bold text-white focus:border-[#d4b26f] focus:outline-none"
              />
              <span className="text-xs text-zinc-400 mt-1 block text-center">+{formData.overloadWeightStep} {formData.weightUnit}</span>
            </div>
          </div>
        </div>

        {/* Rest Timer Preferences */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div>
              <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f]">
                Rest Timer & Feedback
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">
                {isTimerEnabled
                  ? 'Floating rest timer and workout timer buttons are active'
                  : 'Rest timer is completely turned off and hidden'}
              </p>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={isTimerEnabled}
              onClick={() => handleToggleTimerEnabled(!isTimerEnabled)}
              className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-200 touch-manipulation ${
                isTimerEnabled
                  ? 'border-[#d4b26f] bg-[#d4b26f]'
                  : 'border-white/15 bg-zinc-900'
              }`}
              title={isTimerEnabled ? 'Turn off rest timer' : 'Turn on rest timer'}
            >
              <span
                className={`inline-block h-5 w-5 transform rounded-full transition-transform duration-200 ${
                  isTimerEnabled
                    ? 'translate-x-6 bg-black shadow-sm'
                    : 'translate-x-1 bg-zinc-400'
                }`}
              />
            </button>
          </div>

          <div className="space-y-4">
            {isTimerEnabled && (
              <>
                {/* Rest Between Sets */}
                <div className="pt-3 border-t border-white/[0.05]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-200">Rest Between Sets</label>
                    <span className="font-mono text-sm font-bold text-[#eed891]">{formData.restBetweenSetsSeconds ?? 90}s</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {[45, 60, 90, 120, 180].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setFormData({ ...formData, restBetweenSetsSeconds: s, defaultRestSeconds: s })}
                        className={`rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition active:scale-95 ${
                          formData.restBetweenSetsSeconds === s
                            ? 'bg-[#d4b26f] text-black font-extrabold shadow-sm'
                            : 'border border-white/5 bg-[#181820] text-zinc-300 hover:text-white'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <input
                        type="number"
                        min="10"
                        max="600"
                        step="5"
                        value={formData.restBetweenSetsSeconds ?? 90}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 60;
                          setFormData({ ...formData, restBetweenSetsSeconds: val, defaultRestSeconds: val });
                        }}
                        className="w-16 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1.5 text-center font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none"
                      />
                      <span className="text-xs text-zinc-400">sec</span>
                    </div>
                  </div>
                </div>

                {/* Rest Between Exercises */}
                <div className="pt-3 border-t border-white/[0.05]">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-zinc-200">Rest Between Exercises</label>
                    <span className="font-mono text-sm font-bold text-[#eed891]">{formData.restBetweenExercisesSeconds ?? 150}s</span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {[90, 120, 150, 180, 240].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setFormData({ ...formData, restBetweenExercisesSeconds: s })}
                        className={`rounded-lg px-3 py-1.5 font-mono text-xs font-bold transition active:scale-95 ${
                          formData.restBetweenExercisesSeconds === s
                            ? 'bg-[#d4b26f] text-black font-extrabold shadow-sm'
                            : 'border border-white/5 bg-[#181820] text-zinc-300 hover:text-white'
                        }`}
                      >
                        {s}s
                      </button>
                    ))}
                    <div className="flex items-center gap-1.5 ml-auto">
                      <input
                        type="number"
                        min="10"
                        max="600"
                        step="5"
                        value={formData.restBetweenExercisesSeconds ?? 150}
                        onChange={(e) => {
                          const val = parseInt(e.target.value) || 120;
                          setFormData({ ...formData, restBetweenExercisesSeconds: val });
                        }}
                        className="w-16 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1.5 text-center font-mono text-sm font-bold text-white focus:border-[#d4b26f] focus:outline-none"
                      />
                      <span className="text-xs text-zinc-400">sec</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            <div className="pt-3 border-t border-white/[0.05] space-y-3">
              {isTimerEnabled && (
                <>
                  <label className="flex items-center justify-between cursor-pointer gap-3">
                    <span className="text-sm text-zinc-200">
                      Auto-start rest timer when checking a set
                    </span>
                    <input
                      type="checkbox"
                      checked={formData.autoStartRestOnCheck}
                      onChange={(e) =>
                        setFormData({ ...formData, autoStartRestOnCheck: e.target.checked })
                      }
                      className="h-5 w-5 shrink-0 rounded accent-[#d4b26f]"
                    />
                  </label>

                  <label className="flex items-center justify-between cursor-pointer gap-3">
                    <div>
                      <span className="text-sm text-zinc-200 block">
                        Compact floating pill rest timer
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        Stay minimized as a bottom floating pill on auto-start instead of covering sets
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={formData.restTimerStartMinimized ?? true}
                      onChange={(e) => {
                        const next = { ...formData, restTimerStartMinimized: e.target.checked };
                        setFormData(next);
                        onUpdateSettings(next);
                        soundManager.playClickPop();
                      }}
                      className="h-5 w-5 shrink-0 rounded accent-[#d4b26f]"
                    />
                  </label>
                </>
              )}

              <label className="flex items-center justify-between cursor-pointer gap-3">
                <div>
                  <span className="text-sm text-zinc-200 block">
                    Boxing halfway &amp; 15s sprint audio cues
                  </span>
                  <span className="text-[11px] text-zinc-400">
                    Subtle midpoint tone and 15-second finish pulse during boxing rounds
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={formData.boxingAudioCuesEnabled !== false}
                  onChange={(e) => {
                    const next = { ...formData, boxingAudioCuesEnabled: e.target.checked };
                    setFormData(next);
                    onUpdateSettings(next);
                    soundManager.playClickPop();
                  }}
                  className="h-5 w-5 shrink-0 rounded accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer gap-3">
                <span className="text-sm text-zinc-200">
                  Audio bell chime alert when timer ends
                </span>
                <input
                  type="checkbox"
                  checked={formData.soundEnabled}
                  onChange={(e) =>
                    setFormData({ ...formData, soundEnabled: e.target.checked })
                  }
                  className="h-5 w-5 shrink-0 rounded accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer gap-3">
                <span className="text-sm text-zinc-200">
                  Haptic vibration pulses
                </span>
                <input
                  type="checkbox"
                  checked={formData.vibrateEnabled}
                  onChange={(e) =>
                    setFormData({ ...formData, vibrateEnabled: e.target.checked })
                  }
                  className="h-5 w-5 shrink-0 rounded accent-[#d4b26f]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Daily Goals */}
        <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
          <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f] mb-2">
            Activity Targets
          </div>

          <div>
            <label className="text-xs font-bold text-zinc-300">Daily Steps Target</label>
            <input
              type="number"
              step="500"
              value={formData.dailyStepGoal}
              onChange={(e) =>
                setFormData({ ...formData, dailyStepGoal: parseInt(e.target.value) || 10000 })
              }
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-base font-mono font-bold text-white focus:border-[#d4b26f] focus:outline-none"
            />
          </div>
        </div>

        {/* Save Button */}
        <button
          type="submit"
          className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#d4b26f] py-3.5 text-sm font-black uppercase text-black hover:bg-[#e2c487] active:scale-95 transition"
        >
          {savedSuccess ? (
            <>
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Saved!</span>
            </>
          ) : (
            <span>Save Preferences</span>
          )}
        </button>
      </form>

      {/* Guide for Osama */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
        <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f] mb-3">
          Architecture & Storage Protection
        </div>

        <div className="space-y-2.5 text-xs text-zinc-300 leading-relaxed">
          {/* Storage Protection Lock */}
          <div className="rounded-xl bg-zinc-950 p-3.5 border border-white/[0.04]">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-2 font-bold text-sm text-white">
                <Lock className="w-4 h-4 text-[#d4b26f]" />
                <span>Phone Storage Protection Lock</span>
              </div>
              {isPersisted ? (
                <span className="flex items-center gap-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-400">
                  <Check className="w-3 h-3 stroke-[3]" />
                  LOCKED
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleLockStorage}
                  className="rounded-lg bg-[#d4b26f] px-2.5 py-1 text-[11px] font-black text-black hover:bg-[#e2c487] active:scale-95 transition cursor-pointer"
                >
                  Enable Lock
                </button>
              )}
            </div>
            <p className="text-xs text-zinc-400">
              {isPersisted
                ? 'Persistent storage is active. Your phone browser guarantees your workouts and meal data will never be cleared by automatic storage sweeps.'
                : 'Locks your local database so phone cleaner apps and low-storage cleanup sweeps cannot delete your workout history.'}
            </p>
          </div>

          {/* Phone Manager Cleaner Guidance */}
          <div className="rounded-xl bg-zinc-950 p-3.5 border border-amber-500/20">
            <div className="flex items-center gap-2 font-bold text-sm text-amber-300 mb-1">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>How to Stop Phone Cleaners from Wiping Data</span>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed mt-1">
              Phone cleaner apps (like Xiaomi Security Cleaner, Samsung Device Care, Clean Master, or Files by Google) aggressively treat browser caches as junk.
            </p>
            <div className="mt-2 space-y-1.5 text-[11px] text-zinc-300">
              <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                <strong>1. Whitelist in Cleaner:</strong> Open your phone’s <em>Cleaner / Security App</em> → tap <em>Settings</em> (or long press Chrome/Safari) → choose <strong>&quot;Ignore List&quot;</strong> or <strong>&quot;Add to Whitelist&quot;</strong>.
              </div>
              <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                <strong>2. Install to Home Screen:</strong> When installed as an app (PWA), your phone treats it as an application with dedicated persistent quota, not a temporary tab.
              </div>
              <div className="rounded-lg bg-black/40 p-2 border border-white/5">
                <strong>3. Regular Backups:</strong> Use the <em>Export Backup</em> button below once a month to keep a permanent JSON file in your files.
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-zinc-950 p-3.5 border border-white/[0.04]">
            <div className="flex items-center gap-2 font-bold text-sm text-white mb-1">
              <ShieldCheck className="w-4 h-4 text-[#d4b26f]" />
              <span>Local-First IndexedDB Engine (Active)</span>
            </div>
            <p className="text-xs text-zinc-400">
              Workouts, meals, and sets are stored locally on your device with 0ms latency. Operates 100% offline even in gym basements.
            </p>
          </div>

          <div className="rounded-xl bg-zinc-950 p-3.5 border border-white/[0.04]">
            <div className="flex items-center gap-2 font-bold text-sm text-white mb-1">
              <Cloud className="w-4 h-4 text-[#eed891]" />
              <span>Cloud Sync (Firebase Firestore)</span>
            </div>
            <p className="text-xs text-zinc-400">
              {user
                ? 'Active for your isolated account. Local cache stays intact offline and automatically syncs queued changes when Wi-Fi returns.'
                : 'Sign in above to isolate and back up your splits, weights, logs, meals, and routines across devices and phone reinstalls.'}
            </p>
          </div>
        </div>
      </div>

      {/* Backup and Restore */}
      <div className="rounded-2xl border border-white/[0.07] bg-[#121217] p-4 shadow-sm">
        <div className="text-xs font-black uppercase tracking-wider text-[#d4b26f] mb-1">
          Full Data Backup & Restore
        </div>
        <p className="text-xs text-zinc-400 mb-3">
          Download or import your entire gym history and programs as a single JSON file
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={handleExportBackup}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-3 px-2 text-xs font-bold text-zinc-200 hover:text-white hover:border-[#d4b26f]/40 active:scale-95 transition cursor-pointer"
          >
            <Download className="w-4 h-4 text-[#d4b26f]" />
            <span>Download JSON</span>
          </button>

          <button
            type="button"
            onClick={handleCopyBackup}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-3 px-2 text-xs font-bold text-zinc-200 hover:text-white hover:border-[#d4b26f]/40 active:scale-95 transition cursor-pointer"
          >
            {backupCopied ? (
              <>
                <Check className="w-4 h-4 text-emerald-400 stroke-[3]" />
                <span className="text-emerald-400">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-[#eed891]" />
                <span>Copy to Clipboard</span>
              </>
            )}
          </button>

          <input
            type="file"
            accept=".json"
            ref={fileInputRef}
            onChange={handleImportFile}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-[#181820] py-3 px-2 text-xs font-bold text-zinc-200 hover:text-white hover:border-[#eed891]/40 active:scale-95 transition cursor-pointer"
          >
            <Upload className="w-4 h-4 text-[#eed891]" />
            <span>Restore Backup</span>
          </button>
        </div>


        {importStatus && (
          <div className="mt-2.5 text-center text-xs font-semibold text-[#eed891]">
            {importStatus}
          </div>
        )}
      </div>

      {/* Selective Backup Import Sheet */}
      {pendingBackupImport && (
        <div
          onClick={() => !isImportingBackup && setPendingBackupImport(null)}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/85 backdrop-blur-sm p-3 pb-[max(16px,env(safe-area-inset-bottom))]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[430px] rounded-3xl border border-[#d4b26f]/30 bg-[#121217] p-5 shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto no-scrollbar"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-black text-white">Choose What to Restore</h3>
                <p className="text-xs text-zinc-400 truncate max-w-[290px]">
                  {pendingBackupImport.fileName}
                </p>
              </div>
              <button
                type="button"
                disabled={isImportingBackup}
                onClick={() => setPendingBackupImport(null)}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/5 text-zinc-400 hover:text-white cursor-pointer"
                aria-label="Close restore options"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Presets */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  setImportScope({
                    includeWorkouts: true,
                    includeBoxing: true,
                    includeNutrition: false,
                    includeRoutinesAndWalks: true,
                    includeSettings: true,
                  });
                }}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                  importScope.includeWorkouts && importScope.includeBoxing && !importScope.includeNutrition
                    ? 'border-[#d4b26f] bg-[#d4b26f]/15 text-[#eed891]'
                    : 'border-white/10 bg-[#181820] text-zinc-300 hover:text-white'
                }`}
              >
                <div>Skip Nutrition</div>
                <div className="text-[11px] font-normal text-zinc-400">Gym + Boxing + Logs</div>
              </button>

              <button
                type="button"
                onClick={() => {
                  soundManager.playClickPop();
                  setImportScope({
                    includeWorkouts: true,
                    includeBoxing: true,
                    includeNutrition: true,
                    includeRoutinesAndWalks: true,
                    includeSettings: true,
                  });
                }}
                className={`rounded-xl border px-3 py-2 text-left text-xs font-bold transition cursor-pointer ${
                  importScope.includeWorkouts &&
                  importScope.includeBoxing &&
                  importScope.includeNutrition &&
                  importScope.includeSettings
                    ? 'border-[#d4b26f] bg-[#d4b26f]/15 text-[#eed891]'
                    : 'border-white/10 bg-[#181820] text-zinc-300 hover:text-white'
                }`}
              >
                <div>Full Backup</div>
                <div className="text-[11px] font-normal text-zinc-400">Restore every section</div>
              </button>
            </div>

            {/* Individual Checkboxes */}
            <div className="space-y-2">
              <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#181820] p-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">Gym Splits &amp; Workout Logs</div>
                  <div className="text-xs text-zinc-400 tabular-nums">
                    {pendingBackupImport.summary.workoutSystemsCount} splits ·{' '}
                    {pendingBackupImport.summary.workoutLogsCount} workout logs
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={importScope.includeWorkouts}
                  onChange={(e) =>
                    setImportScope((prev) => ({ ...prev, includeWorkouts: e.target.checked }))
                  }
                  className="h-5 w-5 shrink-0 accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#181820] p-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">Boxing Sessions &amp; Logs</div>
                  <div className="text-xs text-zinc-400 tabular-nums">
                    {pendingBackupImport.summary.boxingWorkoutsCount} templates ·{' '}
                    {pendingBackupImport.summary.boxingLogsCount} boxing logs
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={importScope.includeBoxing}
                  onChange={(e) =>
                    setImportScope((prev) => ({ ...prev, includeBoxing: e.target.checked }))
                  }
                  className="h-5 w-5 shrink-0 accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/20 bg-[#181820] p-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">Nutrition &amp; Meal Plans</div>
                  <div className="text-xs text-zinc-400 tabular-nums">
                    {pendingBackupImport.summary.mealSystemsCount} meal plans ·{' '}
                    {pendingBackupImport.summary.nutritionLogsCount} logs · Keep off to protect new Nutrition board
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={importScope.includeNutrition}
                  onChange={(e) =>
                    setImportScope((prev) => ({ ...prev, includeNutrition: e.target.checked }))
                  }
                  className="h-5 w-5 shrink-0 accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#181820] p-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">Walking &amp; Daily Routines</div>
                  <div className="text-xs text-zinc-400 tabular-nums">
                    {pendingBackupImport.summary.walkingSessionsCount} walks ·{' '}
                    {pendingBackupImport.summary.dailyRoutinesCount} routines ·{' '}
                    {pendingBackupImport.summary.routineLogsCount} logs
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={importScope.includeRoutinesAndWalks}
                  onChange={(e) =>
                    setImportScope((prev) => ({
                      ...prev,
                      includeRoutinesAndWalks: e.target.checked,
                    }))
                  }
                  className="h-5 w-5 shrink-0 accent-[#d4b26f]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-[#181820] p-3 cursor-pointer">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-white">App Settings &amp; Theme</div>
                  <div className="text-xs text-zinc-400">
                    {pendingBackupImport.summary.hasSettings
                      ? 'Theme, rest timers, weight unit, daily targets'
                      : 'No settings in backup'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={importScope.includeSettings}
                  onChange={(e) =>
                    setImportScope((prev) => ({ ...prev, includeSettings: e.target.checked }))
                  }
                  className="h-5 w-5 shrink-0 accent-[#d4b26f]"
                />
              </label>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={isImportingBackup}
                onClick={() => setPendingBackupImport(null)}
                className="flex-1 rounded-xl border border-white/10 bg-[#181820] py-3 text-xs font-bold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isImportingBackup ||
                  (!importScope.includeWorkouts &&
                    !importScope.includeBoxing &&
                    !importScope.includeNutrition &&
                    !importScope.includeRoutinesAndWalks &&
                    !importScope.includeSettings)
                }
                onClick={handleConfirmSelectiveImport}
                className="flex-[1.6] rounded-xl bg-[#d4b26f] py-3 text-xs font-black uppercase text-black hover:bg-[#e2c487] disabled:opacity-40 active:scale-95 transition cursor-pointer"
              >
                {isImportingBackup ? 'Restoring...' : 'Restore Selected Data'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

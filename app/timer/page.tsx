'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Lock,
  CheckCircle2,
  Play,
  RotateCcw,
  Zap,
  LogOut,
} from 'lucide-react'
import {
  subscribeSessionSync,
  broadcastSessionEvent,
} from '@/lib/realtimeSync'
import {
  ActiveMatchSession,
  INITIAL_MATCH_SESSION,
  getActiveSession,
  saveActiveSession,
} from '@/lib/sessionStore'
import { formatStopwatchMMSSCC as formatTime } from '@/lib/timeUtils'

function stampNow(ref: React.MutableRefObject<number>) {
  ref.current = Date.now()
}

export default function TimerPage() {
  // 1. AUTH STATE
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [pinInput, setPinInput] = useState('')
  const [pinError, setPinError] = useState('')

  // 2. ACTIVE MATCH SESSION DARI WASIT MASTER
  const [session, setSession] = useState<ActiveMatchSession>(INITIAL_MATCH_SESSION)

  // 3. STOPWATCH RUNTIME
  const [elapsedMs, setElapsedMs] = useState(0)
  const [splitFlash, setSplitFlash] = useState(false)
  const startTimeRef = useRef<number | null>(null)
  const animFrameRef = useRef<number | null>(null)
  const lastLocalActionAtRef = useRef<number>(0)
  const lastSplitAtRef = useRef<number>(0)

  // 4. CONFIRMATION RESET MODAL
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false)

  // =========================================================================
  // LOAD ACTIVE SESSION & SYNC DARI SUPABASE
  // =========================================================================
  const loadSession = useCallback(async () => {
    try {
      const s = await getActiveSession()
      if (s) {
        setSession({
          ...s,
          participants: s.participants || [],
          splits: s.splits || [],
          dnfList: s.dnfList || [],
        })
        if (s.status === 'RUNNING' && s.startTime) {
          startTimeRef.current = s.startTime
        } else if (s.elapsedMs) {
          setElapsedMs(s.elapsedMs)
        }
      }
    } catch {}
  }, [])

  useEffect(() => {
    loadSession()
  }, [loadSession])

  // =========================================================================
  // STOPWATCH ANIMATION LOOP (60FPS ACCURATE TIMESTAMP)
  // =========================================================================
  useEffect(() => {
    if (session.status === 'RUNNING' && startTimeRef.current) {
      const tick = () => {
        const now = Date.now()
        const diff = Math.max(0, now - (startTimeRef.current || now))
        setElapsedMs(diff)
        animFrameRef.current = requestAnimationFrame(tick)
      }
      animFrameRef.current = requestAnimationFrame(tick)
    } else {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
        animFrameRef.current = null
      }
      if (session.status !== 'RUNNING') {
        setElapsedMs(session.elapsedMs || 0)
      }
    }

    return () => {
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current)
      }
    }
  }, [session.status, session.startTime, session.elapsedMs])

  // =========================================================================
  // REALTIME WEBSOCKET SUBSCRIPTION + BACKGROUND HEARTBEAT
  // =========================================================================
  useEffect(() => {
    const unsubscribe = subscribeSessionSync((payload) => {
      if (payload.session) {
        const incoming = payload.session

        // Jika Wasit hanya menggeser urutan atau DNF saat timer RUNNING,
        // jangan timpa splits lokal milik Timer yang sedang berjalan!
        if (payload.action === 'REORDER_WASIT' || payload.action === 'DNF_WASIT') {
          setSession((prev) => {
            const nextParticipants = incoming.participants || prev.participants
            const nextDnfList = incoming.dnfList || prev.dnfList
            const activeFinishersCount = nextParticipants.filter(
              (p) => !nextDnfList.includes(p.bib_number) && p.status !== 'dnf'
            ).length
            const shouldComplete =
              prev.status === 'RUNNING' &&
              prev.splits.length > 0 &&
              prev.splits.length >= Math.max(1, activeFinishersCount)

            if (shouldComplete) {
              startTimeRef.current = null
            }

            return {
              ...prev,
              participants: nextParticipants,
              dnfList: nextDnfList,
              status: shouldComplete
                ? 'TIMER_COMPLETED'
                : incoming.status === 'TIMER_COMPLETED'
                ? 'TIMER_COMPLETED'
                : prev.status,
            }
          })
          return
        }

        setSession(incoming)
        if (incoming.status === 'RUNNING' && incoming.startTime) {
          startTimeRef.current = incoming.startTime
        } else if (incoming.status === 'UNLOCKED') {
          startTimeRef.current = null
          setElapsedMs(0)
        } else if (incoming.status === 'LOCKED' || incoming.status === 'LOCKED_FINAL') {
          startTimeRef.current = null
          setElapsedMs(incoming.elapsedMs || 0)
        }
      }
    })

    // Backup polling ringan setiap 1.5 detik (anti-putus sinyal)
    const interval = setInterval(async () => {
      if (Date.now() - lastLocalActionAtRef.current < 2500) return
      try {
        const remote = await getActiveSession()
        if (!remote || Date.now() - lastLocalActionAtRef.current < 2500) return
        setSession((prev) => {
          // Jangan timpa splits lokal jika Timer sedang aktif mencatat split
          if (
            prev.status === 'RUNNING' &&
            remote.status === 'RUNNING' &&
            prev.matchId === remote.matchId &&
            prev.splits.length >= (remote.splits?.length || 0)
          ) {
            return {
              ...prev,
              participants: remote.participants || prev.participants,
              dnfList: remote.dnfList || prev.dnfList,
            }
          }
          if (remote.status === 'RUNNING' && remote.startTime) {
            startTimeRef.current = remote.startTime
          } else if (remote.status === 'UNLOCKED') {
            startTimeRef.current = null
            setElapsedMs(0)
          }
          return remote
        })
      } catch {}
    }, 1500)

    return () => {
      unsubscribe()
      clearInterval(interval)
    }
  }, [])

  // =========================================================================
  // AUTH PIN SUBMIT
  // =========================================================================
  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pinInput === '1234' || pinInput === '9999') {
      setIsAuthenticated(true)
      setPinError('')
    } else {
      setPinError('PIN salah! Hubungi Supervisor.')
    }
  }

  // =========================================================================
  // ACTIONS: START STOPWATCH (HANYA TIMER YANG START)
  // =========================================================================
  const handleStart = async () => {
    if (session.status !== 'UNLOCKED') return
    stampNow(lastLocalActionAtRef)
    const now = Date.now()
    startTimeRef.current = now

    const updated: ActiveMatchSession = {
      ...session,
      status: 'RUNNING',
      startTime: now,
      elapsedMs: 0,
      splits: [],
      updatedAt: new Date().toISOString(),
    }
    setSession(updated)
    broadcastSessionEvent({ action: 'START_TIMER', session: updated })
    await saveActiveSession(updated)
  }

  // =========================================================================
  // ACTIONS: SPLIT STOPWATCH (OTOMATIS BERHENTI DI SPLIT TERAKHIR)
  // =========================================================================
  const handleSplit = async () => {
    if (session.status !== 'RUNNING' || !startTimeRef.current) return

    const now = Date.now()
    if (now - lastSplitAtRef.current < 250) return
    lastSplitAtRef.current = now
    stampNow(lastLocalActionAtRef)

    const currentElapsed = Math.max(0, now - startTimeRef.current)
    const formatted = formatTime(currentElapsed)

    const currentSplits = session.splits || []
    const nextSplits = [
      ...currentSplits,
      {
        position: currentSplits.length + 1,
        timer: formatted,
        elapsedMs: currentElapsed,
      },
    ]

    // Hitung sisa anak yang harus finish (Total Peserta dikurangi yang DNF)
    const participantsList = session.participants || []
    const dnfList = session.dnfList || []
    const activeFinishersCount = participantsList.filter(
      (p) => !dnfList.includes(p.bib_number) && p.status !== 'dnf'
    ).length
    const targetCount = activeFinishersCount > 0 ? activeFinishersCount : Math.max(1, participantsList.length)

    // Cek apakah ini split terakhir!
    const isCompleted = nextSplits.length >= targetCount

    const updated: ActiveMatchSession = {
      ...session,
      status: isCompleted ? 'TIMER_COMPLETED' : 'RUNNING',
      splits: nextSplits,
      elapsedMs: currentElapsed,
      updatedAt: new Date().toISOString(),
    }

    if (isCompleted) {
      startTimeRef.current = null
    }

    setSession(updated)
    setElapsedMs(currentElapsed)
    setSplitFlash(true)
    setTimeout(() => setSplitFlash(false), 220)
    broadcastSessionEvent({ action: 'SPLIT_TIMER', session: updated })
    await saveActiveSession(updated)
  }

  // =========================================================================
  // ACTIONS: UNDO SPLIT TERAKHIR (JIKA TERPENCET DOUBLE / SALAH SPLIT)
  // =========================================================================
  const handleUndoSplit = async () => {
    if ((session.status !== 'RUNNING' && session.status !== 'TIMER_COMPLETED') || session.splits.length === 0) {
      return
    }
    stampNow(lastLocalActionAtRef)
    const nextSplits = session.splits.slice(0, -1)
    const resumedStartTime = session.startTime || Date.now() - (session.elapsedMs || 0)
    if (session.status === 'TIMER_COMPLETED') {
      startTimeRef.current = resumedStartTime
    }

    const updated: ActiveMatchSession = {
      ...session,
      status: 'RUNNING',
      startTime: resumedStartTime,
      splits: nextSplits,
      updatedAt: new Date().toISOString(),
    }
    setSession(updated)
    broadcastSessionEvent({ action: 'SPLIT_TIMER', session: updated })
    await saveActiveSession(updated)
  }

  // =========================================================================
  // ACTIONS: RESET TIMER (FALSE START / ULANG DARI AWAL)
  // =========================================================================
  const handleReset = async () => {
    stampNow(lastLocalActionAtRef)
    startTimeRef.current = null
    setElapsedMs(0)

    const updated: ActiveMatchSession = {
      ...session,
      status: 'UNLOCKED',
      startTime: null,
      elapsedMs: 0,
      splits: [],
      updatedAt: new Date().toISOString(),
    }
    setSession(updated)
    setIsResetConfirmOpen(false)
    broadcastSessionEvent({ action: 'RESET_TIMER', session: updated })
    await saveActiveSession(updated)
  }

  // =========================================================================
  // RENDER: LOGIN VIEW
  // =========================================================================
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#FF6F9C] via-[#FFB88E] to-[#FFD684] flex flex-col items-center justify-center p-4 selection:bg-[#FFD451] selection:text-slate-950">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-sm bg-white/10 backdrop-blur-xl border-2 border-white/20 rounded-3xl p-6 sm:p-8 shadow-2xl text-center"
        >
          <div className="w-16 h-16 bg-gradient-to-tr from-amber-400 to-yellow-300 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg text-slate-950 font-black text-2xl">
            ⏱️
          </div>
          <h1 className="font-display font-black text-2xl text-white tracking-wide uppercase">
            MEJA TIMEKEEPER
          </h1>
          <p className="text-xs text-blue-200 mt-1 mb-6">
            Panel Stopwatch Resmi Olimpiakids
          </p>

          <form onSubmit={handlePinSubmit} className="space-y-4">
            <input
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Masukkan 4 Digit PIN"
              className="w-full bg-white/20 border-2 border-white/30 rounded-2xl px-4 py-3 text-center text-2xl font-black tracking-[0.5em] text-white placeholder:text-blue-300/50 placeholder:tracking-normal placeholder:text-sm focus:outline-none focus:border-yellow-400 focus:ring-4 focus:ring-yellow-400/20 transition-all"
              autoFocus
            />
            {pinError && <p className="text-xs font-bold text-red-400">{pinError}</p>}
            <button
              type="submit"
              className="w-full bg-gradient-to-b from-yellow-400 to-amber-500 hover:from-yellow-300 hover:to-amber-400 text-amber-950 font-display font-black text-base py-3.5 px-6 rounded-2xl shadow-[0_4px_0_rgba(180,83,9,1)] active:translate-y-1 active:shadow-none transition-all"
            >
              MASUK KE MEJA TIMER
            </button>
          </form>
          <div className="mt-6 pt-4 border-t border-white/10 text-[11px] text-blue-300/70">
            PIN Petugas Timer: <code className="text-yellow-300 font-bold">1234</code>
          </div>
        </motion.div>
      </div>
    )
  }

  // =========================================================================
  // VIEW: TERKUNCI (KOSONG SELAMA WASIT BELUM BUKA GEMBOK)
  // =========================================================================
  const statusUpper = (session.status || 'LOCKED').toUpperCase()
  const isMatchLocked = statusUpper === 'LOCKED'
  const isMatchFinal = statusUpper === 'LOCKED_FINAL'

  if (isMatchLocked || isMatchFinal) {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#FF6F9C] via-[#FFB88E] to-[#FFD684] text-slate-900 flex flex-col justify-between selection:bg-[#FFD451] selection:text-slate-950 font-sans p-4">
        {/* Header Minimal */}
        <header className="max-w-md w-full mx-auto flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="text-2xl">⏱️</span>
            <h1 className="font-display font-black text-base text-white uppercase tracking-wider flex items-center gap-2">
              <span>MEJA TIMER</span>
              <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-[#FF6F9C] to-[#FC93EF] text-white text-[9px] font-black tracking-widest">
                SERIES 2
              </span>
            </h1>
          </div>
          <button
            onClick={() => setIsAuthenticated(false)}
            className="p-2 bg-white/80 hover:bg-red-100 text-slate-700 hover:text-red-600 rounded-xl border-2 border-white shadow-sm"
            title="Keluar"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </header>

        {/* Locked Card Message */}
        <main className="max-w-md w-full mx-auto my-auto py-8">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="bg-white/95 border-[3px] border-white rounded-3xl p-7 text-center shadow-2xl space-y-4 text-slate-900"
          >
            <div className="w-16 h-16 rounded-2xl bg-amber-400/10 border border-amber-400/30 text-amber-300 flex items-center justify-center mx-auto text-2xl">
              <Lock className="w-8 h-8" />
            </div>

            <div>
              <span className="text-xs font-mono font-black text-amber-400 uppercase tracking-widest bg-amber-400/10 px-3 py-1 rounded-full border border-amber-400/30">
                {session.matchTitle || 'MATCH 1'}
              </span>
              <h2 className="font-display font-black text-xl sm:text-2xl text-white tracking-wide uppercase mt-3">
                {isMatchFinal ? 'MATCH SELESAI' : 'TIMER TERKUNCI'}
              </h2>
            </div>

            <div className="pt-3 border-t border-slate-800 flex items-center justify-center gap-2 text-xs text-slate-400 font-bold">
              <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
              <span>Menunggu Wasit membuka gembok</span>
            </div>
          </motion.div>
        </main>
        <div />
      </div>
    )
  }

  // =========================================================================
  // VIEW: UNLOCKED & ACTIVE (STOPWATCH SIAP DIGUNAKAN)
  // =========================================================================
  const isRunning = statusUpper === 'RUNNING'
  const isCompleted = statusUpper === 'TIMER_COMPLETED'
  const isUnlocked = statusUpper === 'UNLOCKED'
  const participantsList = session.participants || []
  const dnfList = session.dnfList || []
  const activeFinishersTarget = participantsList.filter(
    (p) => !dnfList.includes(p.bib_number) && p.status !== 'dnf'
  ).length
  const targetCount = activeFinishersTarget > 0 ? activeFinishersTarget : Math.max(1, participantsList.length)

  return (
    <div className="h-[100dvh] overflow-hidden bg-gradient-to-b from-[#FF6F9C] via-[#FFB88E] to-[#FFD684] text-slate-900 flex flex-col justify-between selection:bg-[#FFD451] selection:text-slate-950 font-sans p-3 sm:p-4">
      {/* Top Header */}
      <header className="max-w-md w-full mx-auto flex items-center justify-between pb-3 border-b border-slate-800 shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="text-2xl">⏱️</span>
          <div>
            <h1 className="font-display font-black text-base text-white uppercase tracking-wider leading-none">
              {session.matchTitle}
            </h1>
            <span className="text-[10px] text-emerald-400 font-bold">
              SIAP TANDING
            </span>
          </div>
        </div>

        <button
          onClick={() => setIsResetConfirmOpen(true)}
          className="px-2.5 py-1.5 bg-white/80 hover:bg-white active:scale-95 text-slate-800 rounded-xl text-xs font-bold border-2 border-white flex items-center gap-1 shadow-sm"
          title="Reset Stopwatch"
        >
          <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
          <span>Reset</span>
        </button>
      </header>

      {/* Main Stopwatch Section */}
      <main className="max-w-md w-full mx-auto flex-1 flex flex-col justify-between py-3 space-y-3 min-h-0">
        {/* BIG NEON STOPWATCH DISPLAY */}
        <div
          className={`bg-[#8758CA] text-white border-[3px] border-white/85 rounded-3xl p-4 sm:p-5 text-center shadow-xl relative overflow-hidden shrink-0 transition-colors duration-150 ${
            splitFlash ? 'border-emerald-400 ring-4 ring-emerald-400/20' : 'border-slate-800'
          }`}
        >
          <div className="text-[10px] font-mono font-black uppercase tracking-widest text-slate-400 mb-1 flex items-center justify-center gap-1.5">
            {isRunning && <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />}
            <span>
              {isRunning
                ? 'BERJALAN'
                : isCompleted
                ? 'SELESAI'
                : 'STANDBY'}
            </span>
          </div>

          <div className="font-mono font-black text-6xl sm:text-7xl text-amber-300 tracking-wider tabular-nums leading-none select-none drop-shadow-[0_0_20px_rgba(251,191,36,0.4)] my-2">
            {formatTime(elapsedMs)}
          </div>

          <div className="text-xs font-bold text-slate-400">
            {session.splits.length} / {targetCount} Finish
          </div>
        </div>

        {/* PRIMARY ACTION BUTTONS */}
        <div className="space-y-2 shrink-0">
          {isUnlocked && (
            <button
              onClick={handleStart}
              className="w-full py-5 bg-gradient-to-r from-emerald-500 to-green-400 hover:from-emerald-400 hover:to-green-300 active:scale-95 text-slate-950 font-display font-black text-xl rounded-2xl shadow-[0_6px_0_rgba(5,150,105,1)] flex items-center justify-center gap-2.5 transition-all"
            >
              <Play className="w-6 h-6 fill-current" />
              <span>START</span>
            </button>
          )}

          {isRunning && (
            <button
              onClick={handleSplit}
              className="w-full py-6 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 hover:from-amber-300 hover:to-yellow-200 active:scale-95 text-slate-950 font-display font-black text-2xl rounded-2xl shadow-[0_6px_0_rgba(180,83,9,1)] flex items-center justify-center gap-3 transition-all"
            >
              <Zap className="w-7 h-7 fill-current text-slate-950" />
              <span>SPLIT #{(session.splits || []).length + 1}</span>
            </button>
          )}

          {isCompleted && (
            <div className="p-3.5 bg-emerald-950/40 border-2 border-emerald-500/60 rounded-2xl text-center">
              <div className="font-display font-black text-sm text-emerald-400 uppercase flex items-center justify-center gap-1.5">
                <CheckCircle2 className="w-5 h-5" />
                <span>STOPWATCH SELESAI • MENUNGGU WASIT</span>
              </div>
            </div>
          )}
        </div>

        {/* LIST SPLIT TERCATAT */}
        <div className="flex-1 bg-white/35 backdrop-blur-md border-[3px] border-white/85 rounded-2xl p-3 flex flex-col min-h-0 overflow-hidden shadow-lg">
          <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs font-black uppercase tracking-wider text-slate-400 shrink-0">
            <span>SPLIT WAKTU</span>
            <div className="flex items-center gap-2">
              {(isRunning || isCompleted) && session.splits.length > 0 && (
                <button
                  onClick={handleUndoSplit}
                  className="px-2 py-0.5 bg-[#FFD451] hover:bg-amber-300 text-slate-900 rounded-lg border border-white text-[10px] font-black uppercase tracking-wider transition-colors shadow-sm"
                  title="Batalkan split terakhir"
                >
                  Undo
                </button>
              )}
              <span>{session.splits.length} / {targetCount}</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-1.5 pt-2 pr-1 custom-scrollbar">
            {session.splits.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500 font-bold">
                Belum ada catatan waktu
              </div>
            ) : (
              session.splits.map((s) => (
                <div
                  key={s.position}
                  className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/95 border-2 border-white font-mono text-slate-900 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-lg bg-amber-400/20 text-amber-300 text-xs font-black flex items-center justify-center border border-amber-400/30">
                      #{s.position}
                    </span>
                    <span className="text-xs font-bold text-slate-300">Posisi {s.position}</span>
                  </div>
                  <span className="text-sm font-black text-emerald-400 tracking-wider">
                    {s.timer}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </main>

      {/* MODAL RESET CONFIRMATION */}
      <AnimatePresence>
        {isResetConfirmOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-sm bg-white/95 border-[3px] border-white rounded-3xl p-5 shadow-2xl space-y-4 text-center text-slate-900"
            >
              <div className="w-12 h-12 bg-amber-400/10 text-amber-300 rounded-2xl flex items-center justify-center mx-auto">
                <RotateCcw className="w-6 h-6" />
              </div>
              <h3 className="font-display font-black text-base text-white uppercase">
                Ulang Stopwatch Match Ini?
              </h3>
              <p className="text-xs text-slate-400">
                Waktu yang berjalan dan catatan split akan direset ke 00:00.00 untuk mengulang lomba (false start).
              </p>

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => setIsResetConfirmOpen(false)}
                  className="flex-1 py-2.5 bg-slate-200 hover:bg-slate-300 text-slate-800 rounded-xl text-xs font-bold"
                >
                  Batal
                </button>
                <button
                  onClick={handleReset}
                  className="flex-1 py-2.5 bg-amber-400 hover:bg-amber-300 text-slate-950 rounded-xl text-xs font-black shadow-lg"
                >
                  Ya, Ulang Timer
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  )
}

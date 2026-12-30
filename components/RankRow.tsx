'use client'

import React from 'react'
import { motion } from 'framer-motion'

export type RowMovement = 'up' | 'down' | 'idle'
export type RowCelebration = 'none' | 'top3' | 'champion' | 'reveal'

interface RankRowProps {
  rank: number
  bib_number: string
  participant_name: string
  duration_ms: number | null
  status?: string
  finish_time?: string | null
  index?: number
  movement?: RowMovement
  celebration?: RowCelebration
}

// Format timer MM.SS.CC (menit.detik.centidetik) contoh: 15000ms -> "00.15.00"
export function formatTimerMMSSCC(ms: number | null): string {
  if (ms === null || ms === undefined || isNaN(ms)) return '--.--.--'
  const min = Math.floor(ms / 60000)
  const sec = Math.floor((ms % 60000) / 1000)
  const cs = Math.floor((ms % 1000) / 10)

  const pad = (n: number) => n.toString().padStart(2, '0')
  return `${pad(min)}.${pad(sec)}.${pad(cs)}`
}

export default function RankRow({
  rank,
  bib_number,
  participant_name,
  duration_ms,
  status,
  finish_time,
  celebration = 'none',
}: RankRowProps) {
  const isDnf =
    status === 'disqualified' ||
    status === 'dnf' ||
    finish_time === 'DNF' ||
    finish_time === 'dnf'
  const hasTime = duration_ms !== null && duration_ms !== undefined && !isNaN(duration_ms) && !isDnf
  const isFirst = rank === 1 && hasTime
  const isSecond = rank === 2 && hasTime
  const isThird = rank === 3 && hasTime

  // Base style & Series 2 white card
  let rowStyle =
    'bg-white border-2 border-white text-slate-800 shadow-[0_3px_0_rgba(255,111,156,0.22)]'
  let rankTabStyle = 'bg-[#FFD451] text-slate-900'
  let timerStyle = 'bg-[#FF6F9C] text-white shadow-sm'
  let badgeIcon: React.ReactNode = null

  if (isDnf) {
    rowStyle =
      'bg-gradient-to-r from-red-600 via-rose-600 to-red-700 border-2 border-red-300 text-white shadow-[0_3px_0_rgba(153,27,27,1)]'
    rankTabStyle = 'bg-red-950/70 text-red-100'
    timerStyle = 'bg-red-950 text-red-100 font-black border border-red-400/60 shadow-inner'
  } else if (isFirst) {
    rowStyle =
      'bg-gradient-to-r from-[#FFD451]/30 via-white to-white border-2 border-[#FFD451] text-slate-950 shadow-[0_4px_0_#FFA229]'
    rankTabStyle = 'bg-[#FF6F9C] text-white'
    timerStyle = 'bg-[#EF650C] text-white shadow-md'
    badgeIcon = (
      <motion.span
        animate={{ scale: [1, 1.2, 1], rotate: [0, 8, -8, 0] }}
        transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
        className="inline-block mr-0.5 sm:mr-1 text-base sm:text-xl md:text-2xl"
      >
        🥇
      </motion.span>
    )
  } else if (isSecond) {
    rowStyle =
      'bg-gradient-to-r from-[#E3F8F5] via-white to-white border-2 border-[#8FE5DC] text-slate-900 shadow-[0_3px_0_#8FE5DC]'
    rankTabStyle = 'bg-[#8FE5DC] text-slate-900'
    timerStyle = 'bg-[#FF6F9C] text-white shadow-md'
    badgeIcon = (
      <motion.span
        animate={{ scale: [1, 1.2, 1], rotate: [0, -7, 7, 0] }}
        transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut', delay: 0.2 }}
        className="inline-block mr-0.5 sm:mr-1 text-base sm:text-2xl md:text-3xl drop-shadow-sm"
      >
        🥈
      </motion.span>
    )
  } else if (isThird) {
    rowStyle =
      'bg-gradient-to-r from-[#E3F8F5]/70 via-white to-white border-2 border-[#8FE5DC] text-slate-900 shadow-[0_3px_0_#8FE5DC]'
    rankTabStyle = 'bg-[#8FE5DC] text-slate-900'
    timerStyle = 'bg-[#FF6F9C] text-white shadow-md'
    badgeIcon = (
      <motion.span
        animate={{ scale: [1, 1.15, 1], rotate: [0, 6, -6, 0] }}
        transition={{ repeat: Infinity, duration: 2.6, ease: 'easeInOut', delay: 0.4 }}
        className="inline-block mr-0.5 sm:mr-1 text-base sm:text-xl md:text-2xl"
      >
        🥉
      </motion.span>
    )
  }

  const isChampionCelebration = celebration === 'champion'
  const isTop3Celebration = celebration === 'top3'
  const isRevealCelebration = celebration === 'reveal'

  const targetZIndex = isChampionCelebration
    ? 55
    : isTop3Celebration
    ? 50
    : isRevealCelebration
    ? 45
    : 20

  let celebrationClasses = ''
  if (!isDnf) {
    if (isChampionCelebration) {
      celebrationClasses =
        'ring-4 sm:ring-[5px] ring-yellow-300 shadow-[0_8px_30px_rgba(234,179,8,0.7)]'
    } else if (isTop3Celebration) {
      celebrationClasses =
        'ring-4 ring-amber-400 shadow-[0_6px_24px_rgba(245,158,11,0.55)]'
    } else if (isRevealCelebration) {
      celebrationClasses =
        'ring-4 ring-sky-400 shadow-[0_6px_25px_rgba(56,189,248,0.75)] animate-pulse'
    }
  }

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 16 }}
      animate={{
        opacity: 1,
        y: 0,
        zIndex: targetZIndex,
      }}
      exit={{ opacity: 0, transition: { duration: 0.2 } }}
      transition={{
        layout: {
          duration: 2.4,
          ease: [0.16, 1, 0.3, 1], // Broadcast ultra-smooth glide curve
        },
        opacity: { duration: 0.3 },
      }}
      className={`grid items-center rounded-lg sm:rounded-xl md:rounded-2xl min-h-[36px] sm:min-h-[44px] md:min-h-[50px] lg:min-h-[54px] xl:min-h-[58px] mb-1 sm:mb-1.5 md:mb-2 pr-2.5 sm:pr-4 md:pr-5 overflow-hidden select-none relative transition-[background,border-color,box-shadow,color] duration-500 ease-out ${rowStyle} ${celebrationClasses}`}
      style={{
        gridTemplateColumns: '10% 20% 48% 22%',
      }}
    >
      {/* Kolom 1 (10%): NO DENGAN TAB WARNA SERIES 2 */}
      <div className={`h-full text-center font-display font-black text-sm sm:text-xl md:text-2xl lg:text-2xl xl:text-3xl flex items-center justify-center py-1 sm:py-1.5 lg:py-2 ${rankTabStyle}`}>
        {isDnf ? (
          <span className="text-[11px] sm:text-xs font-black px-1.5 py-0.5 rounded bg-red-950 text-red-200 border border-red-400/50">
            DNF
          </span>
        ) : !hasTime ? (
          <span className="text-slate-400 font-bold select-none">-</span>
        ) : (
          <>
            {badgeIcon}
            <motion.span
              key={rank}
              initial={{
                scale: 1.3,
                opacity: 0.3,
              }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              transition={{ duration: 0.8, delay: 0.35, ease: 'easeOut' }}
            >
              {rank}
            </motion.span>
          </>
        )}
      </div>

      {/* Kolom 2 (20%): NOMOR DADA */}
      <div className="text-center font-mono font-bold text-xs sm:text-sm md:text-base lg:text-lg xl:text-xl tracking-wide">
        {bib_number}
      </div>

      {/* Kolom 3 (48%): NAMA ANAK */}
      <div className="font-sans font-extrabold text-xs sm:text-base md:text-lg lg:text-xl xl:text-2xl truncate pl-2 sm:pl-3 pr-1 flex items-center gap-1.5">
        <span className="truncate">{participant_name}</span>
        {isFirst && !isDnf && <span className="text-xs sm:text-base shrink-0">👑</span>}
      </div>

      {/* Kolom 4 (22%): TIMER DENGAN WARNA SPESIAL (JIKA DNF, MUNCULKAN DNF) */}
      <div className="flex justify-center items-center">
        <div
          className={`w-[95%] sm:w-[88%] max-w-[130px] md:max-w-[150px] xl:max-w-[165px] py-1 sm:py-1.5 lg:py-2 rounded-full text-center font-mono font-black tabular-nums text-[11px] sm:text-sm md:text-base lg:text-lg xl:text-xl tracking-tight ${timerStyle}`}
        >
          {isDnf ? 'DNF' : formatTimerMMSSCC(duration_ms)}
        </div>
      </div>
    </motion.div>
  )
}

import React, { useState } from 'react';
import { AthleteRecord } from '../../types';
import { getVAMFromTest } from '../../calculations/paceCalculator';
import { speedToPace } from '../../calculations/vo2Calculator';
import {
  generateTrainingPlanPDF,
  shareTrainingPlanPDF,
} from '../../services/pdfGenerator';
import {
  X,
  Download,
  Share2,
  Gauge,
  Calendar,
  Activity,
  ShieldCheck,
} from 'lucide-react';

interface AthleteDetailsModalProps {
  athlete: AthleteRecord;
  onClose: () => void;
}

export const AthleteDetailsModal: React.FC<AthleteDetailsModalProps> = ({
  athlete,
  onClose,
}) => {
  const [selectedWeekIndex, setSelectedWeekIndex] = useState(0);
  const [shareStatus, setShareStatus] = useState<string | null>(null);

  const vam = getVAMFromTest(athlete.vo2Test);
  const currentWeek = athlete.plan.weeks[selectedWeekIndex] || athlete.plan.weeks[0];

  const handleShare = async () => {
    const res = await shareTrainingPlanPDF(
      athlete.profile,
      athlete.plan,
      athlete.vo2Test,
      [athlete.vo2Test]
    );
    if (res.status === 'shared') {
      setShareStatus('PDF compartilhado com sucesso!');
    } else if (res.status === 'downloaded') {
      setShareStatus('PDF baixado no dispositivo para compartilhamento.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md overflow-y-auto">
      <div className="max-w-xl mx-auto p-4 pt-[max(env(safe-area-inset-top,0px),1.25rem)] pb-[max(env(safe-area-inset-bottom,0px),2rem)] space-y-5">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#222222] pb-3">
          <div>
            <span className="text-[10px] uppercase tracking-widest text-[#FF5500] font-mono font-bold">
              FICHA DO ATLETA & PLANILHA
            </span>
            <h2 className="text-lg font-black text-white">{athlete.profile.name}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 bg-[#171717] hover:bg-[#242424] text-[#CCCCCC] hover:text-white rounded-xl border border-[#2a2a2a]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Athlete Metrics Summary */}
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="p-3 bg-[#141414] border border-[#252525] rounded-2xl">
            <div className="text-[10px] text-[#777777] uppercase font-bold flex items-center justify-center space-x-1">
              <Gauge className="w-3 h-3 text-[#FF5500]" />
              <span>VO₂max</span>
            </div>
            <div className="text-base font-black text-white font-mono mt-0.5">
              {athlete.vo2Test.vo2max.toFixed(2)}
            </div>
            <div className="text-[10px] text-[#FF5500] font-bold">
              {athlete.vo2Test.classification}
            </div>
          </div>

          <div className="p-3 bg-[#141414] border border-[#252525] rounded-2xl">
            <div className="text-[10px] text-[#777777] uppercase font-bold flex items-center justify-center space-x-1">
              <Activity className="w-3 h-3 text-[#FF5500]" />
              <span>VAM</span>
            </div>
            <div className="text-base font-black text-white font-mono mt-0.5">
              {vam.toFixed(1)} km/h
            </div>
            <div className="text-[10px] text-[#AAAAAA] font-mono">
              {speedToPace(vam)}
            </div>
          </div>

          <div className="p-3 bg-[#141414] border border-[#252525] rounded-2xl">
            <div className="text-[10px] text-[#777777] uppercase font-bold flex items-center justify-center space-x-1">
              <Calendar className="w-3 h-3 text-[#FF5500]" />
              <span>Objetivo</span>
            </div>
            <div className="text-base font-black text-white uppercase mt-0.5">
              {athlete.profile.targetDistance}
            </div>
            <div className="text-[10px] text-[#AAAAAA]">
              {athlete.profile.weeklyFrequency}x/sem • {athlete.plan.totalWeeks} sem
            </div>
          </div>
        </div>

        {/* PDF Download & Share Actions */}
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() =>
              generateTrainingPlanPDF(
                athlete.profile,
                athlete.plan,
                athlete.vo2Test,
                [athlete.vo2Test]
              )
            }
            className="py-3 px-3 bg-[#181818] hover:bg-[#222222] border border-[#2e2e2e] text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2"
          >
            <Download className="w-4 h-4 text-[#FF5500]" />
            <span>BAIXAR PDF</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="py-3 px-3 bg-[#FF5500] hover:bg-[#FF6600] text-black font-black text-xs rounded-xl flex items-center justify-center space-x-2"
          >
            <Share2 className="w-4 h-4" />
            <span>COMPARTILHAR PDF</span>
          </button>
        </div>

        {shareStatus && (
          <div className="p-2.5 bg-[#161616] border border-[#2a2a2a] rounded-xl text-xs text-emerald-400 text-center">
            {shareStatus}
          </div>
        )}

        {/* Week Selector */}
        <div className="space-y-3">
          <div className="flex items-center space-x-2 overflow-x-auto pb-1">
            {athlete.plan.weeks.map((wk, idx) => (
              <button
                key={wk.weekNumber}
                type="button"
                onClick={() => setSelectedWeekIndex(idx)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 border transition-all ${
                  selectedWeekIndex === idx
                    ? 'bg-[#FF5500] text-black border-[#FF5500]'
                    : 'bg-[#141414] text-[#AAAAAA] border-[#262626]'
                }`}
              >
                Semana {wk.weekNumber}
              </button>
            ))}
          </div>

          {currentWeek && (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#AAAAAA] px-1">
                <span>
                  Fase: <strong className="text-white">{currentWeek.phaseName}</strong>
                </span>
                <span className="font-mono">
                  Volume: <strong className="text-[#FF5500]">{currentWeek.targetVolumeKm} km</strong>
                </span>
              </div>

              <div className="space-y-2">
                {currentWeek.sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className={`p-3.5 rounded-2xl border text-xs space-y-1 ${
                      sess.isRestDay
                        ? 'bg-[#0c0c0c] border-[#1c1c1c] text-[#666666]'
                        : sess.isSimulado
                        ? 'bg-[#1a120c] border-[#FF5500]/50'
                        : 'bg-[#141414] border-[#252525]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white">
                        {sess.dayName} — {sess.title}
                      </span>
                      {!sess.isRestDay && (
                        <span className="font-mono font-bold text-[#FF5500]">
                          {sess.estimatedDistanceKm} km
                        </span>
                      )}
                    </div>
                    {!sess.isRestDay ? (
                      <p className="text-[11px] text-[#AAAAAA]">{sess.mainBlockDetails}</p>
                    ) : (
                      <p className="text-[11px] text-[#666666]">Descanso programado</p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Responsibility Audit Footer */}
        <div className="p-3 bg-[#111111] border border-[#222222] rounded-xl flex items-center space-x-2 text-[11px] text-[#888888]">
          <ShieldCheck className="w-4 h-4 text-[#FF5500] shrink-0" />
          <span>
            Cadastro registrado sob termo de responsabilidade em{' '}
            {new Date(athlete.responsibilityAcceptedAt).toLocaleDateString('pt-BR')}.
          </span>
        </div>
      </div>
    </div>
  );
};

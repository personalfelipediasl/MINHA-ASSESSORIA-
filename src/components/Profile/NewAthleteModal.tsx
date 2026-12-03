import React, { useState } from 'react';
import {
  UserProfile,
  Gender,
  RunnerLevel,
  WeeklyFrequency,
  TargetDistance,
  TargetGoalType,
  RunningExperience,
  VO2TestRecord,
  AthleteRecord,
  calculateAgeFromBirthDate,
} from '../../types';
import { GENERAL_APP_DISCLAIMER } from '../../data/vo2Tables';
import {
  calculateCooperVO2,
  calculateCooperSpeedKmH,
  calculateCooperPace,
  calculateIncrementalVO2,
  classifyVO2,
  speedToPace,
} from '../../calculations/vo2Calculator';
import { generateMacrocyclePlan } from '../../calculations/trainingCalculator';
import { saveAthlete, MAX_ATHLETES } from '../../storage/indexedDB';
import {
  generateTrainingPlanPDF,
  shareTrainingPlanPDF,
} from '../../services/pdfGenerator';
import {
  X,
  ChevronRight,
  ChevronLeft,
  Check,
  AlertTriangle,
  ShieldCheck,
  Gauge,
  Download,
  Share2,
  UserPlus,
  CheckCircle2,
} from 'lucide-react';

interface NewAthleteModalProps {
  currentAthletesCount: number;
  onClose: () => void;
  onAthleteSaved: (athlete: AthleteRecord) => void;
}

type Vo2InputMode = 'cooper' | 'incremental' | 'direct';

export const NewAthleteModal: React.FC<NewAthleteModalProps> = ({
  currentAthletesCount,
  onClose,
  onAthleteSaved,
}) => {
  // Step 0: Mandatory responsibility confirmation
  // Steps 1-4: Base profile (same structure as main Onboarding)
  // Step 5: VO2max assessment
  // Step 6: Saved confirmation with Download & Share PDF
  const [step, setStep] = useState<number>(0);
  const [responsibilityAccepted, setResponsibilityAccepted] = useState<boolean>(false);

  // Step 1: Personal & Schedule
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState<string>('1994-05-15');
  const [gender, setGender] = useState<Gender>('masculino');
  const [level, setLevel] = useState<RunnerLevel>('iniciante');
  const [weeklyFrequency, setWeeklyFrequency] = useState<WeeklyFrequency>(3);
  const [preferredDays, setPreferredDays] = useState<number[]>([1, 3, 6]);
  const [simuladoDayOfWeek, setSimuladoDayOfWeek] = useState<number>(6);

  // Step 2: Running History
  const [experience, setExperience] = useState<RunningExperience>('menos_3_meses');
  const [maxRecentDistanceKm, setMaxRecentDistanceKm] = useState<number | ''>('');
  const [knowsBestTime, setKnowsBestTime] = useState<boolean>(false);
  const [bestRecentDistance, setBestRecentDistance] = useState('');
  const [bestRecentTime, setBestRecentTime] = useState('');

  // Step 3: Health & Limitations
  const [hasHealthCondition, setHasHealthCondition] = useState<boolean>(false);
  const [healthConditionDetails, setHealthConditionDetails] = useState('');
  const [hasPain, setHasPain] = useState<boolean>(false);
  const [painLocations, setPainLocations] = useState<string[]>([]);

  // Step 4: Goal
  const [targetDistance, setTargetDistance] = useState<TargetDistance>('5km');
  const [customDistanceKm, setCustomDistanceKm] = useState<number | ''>('');
  const [goalType, setGoalType] = useState<TargetGoalType>('completar');
  const [targetHours, setTargetHours] = useState<number>(0);
  const [targetMinutes, setTargetMinutes] = useState<number>(30);
  const [targetSeconds, setTargetSeconds] = useState<number>(0);
  const [hasTargetDate, setHasTargetDate] = useState<boolean>(false);
  const [targetDate, setTargetDate] = useState<string>('');

  // Step 5: VO2max Data
  const [vo2Mode, setVo2Mode] = useState<Vo2InputMode>('cooper');
  const [cooperDistanceMeters, setCooperDistanceMeters] = useState<number | ''>(2000);
  const [incrementalSpeedKmH, setIncrementalSpeedKmH] = useState<number | ''>(12);
  const [incrementalIncline, setIncrementalIncline] = useState<boolean>(true);
  const [directVo2max, setDirectVo2max] = useState<number | ''>(42);
  const [maxHeartRate, setMaxHeartRate] = useState<number | ''>('');

  // Saving / Completion state
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAthlete, setSavedAthlete] = useState<AthleteRecord | null>(null);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const calculatedAge = calculateAgeFromBirthDate(birthDate);
  const safeAge = calculatedAge > 0 ? calculatedAge : 30;
  const daysLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  const togglePreferredDay = (dayIndex: number) => {
    if (preferredDays.includes(dayIndex)) {
      if (preferredDays.length > 1) {
        setPreferredDays(preferredDays.filter((d) => d !== dayIndex));
      }
    } else {
      if (preferredDays.length < weeklyFrequency) {
        setPreferredDays([...preferredDays, dayIndex].sort((a, b) => a - b));
      } else {
        setPreferredDays([...preferredDays.slice(1), dayIndex].sort((a, b) => a - b));
      }
    }
  };

  const togglePainLocation = (loc: string) => {
    if (painLocations.includes(loc)) {
      setPainLocations(painLocations.filter((l) => l !== loc));
    } else {
      setPainLocations([...painLocations, loc]);
    }
  };

  // Compute live VO2max preview using the exact app formulas
  const computeVo2Preview = () => {
    if (vo2Mode === 'cooper') {
      const dist = typeof cooperDistanceMeters === 'number' ? cooperDistanceMeters : 0;
      if (dist <= 504) return null;
      const vo2max = calculateCooperVO2(dist);
      const speedKmH = calculateCooperSpeedKmH(dist);
      const pace = calculateCooperPace(dist);
      const classification = classifyVO2(vo2max, safeAge, gender);
      return {
        vo2max,
        speedKmH,
        pace,
        classification,
        protocol: 'cooper' as const,
        cooperDistanceMeters: dist,
      };
    }

    if (vo2Mode === 'incremental') {
      const spd = typeof incrementalSpeedKmH === 'number' ? incrementalSpeedKmH : 0;
      if (spd < 3 || spd > 25) return null;
      const { vo2max } = calculateIncrementalVO2(spd);
      const pace = speedToPace(spd);
      const classification = classifyVO2(vo2max, safeAge, gender);
      return {
        vo2max,
        speedKmH: spd,
        pace,
        classification,
        protocol: 'incremental' as const,
        incrementalMaxSpeedKmH: spd,
      };
    }

    // Direct VO2max input
    const directVal = typeof directVo2max === 'number' ? directVo2max : 0;
    if (directVal <= 10 || directVal > 95) return null;
    const vo2max = Number(directVal.toFixed(2));
    const speedKmH = Number((vo2max / 3.5).toFixed(1));
    const pace = speedToPace(speedKmH);
    const classification = classifyVO2(vo2max, safeAge, gender);
    return {
      vo2max,
      speedKmH,
      pace,
      classification,
      protocol: 'cooper' as const,
      isDirect: true,
    };
  };

  const vo2Preview = computeVo2Preview();

  const handleSaveNewAthlete = async () => {
    setSaveError(null);
    if (!responsibilityAccepted) {
      setSaveError('Você precisa aceitar o termo de responsabilidade antes de salvar.');
      return;
    }
    if (!name.trim()) {
      setSaveError('Informe o nome do atleta.');
      return;
    }
    if (!vo2Preview) {
      setSaveError('Informe os dados válidos de VO₂max do atleta.');
      return;
    }
    if (currentAthletesCount >= MAX_ATHLETES) {
      setSaveError(`Limite máximo de ${MAX_ATHLETES} atletas atingido.`);
      return;
    }

    const nowIso = new Date().toISOString();
    const athleteId = `athlete_${Date.now()}`;

    const athleteProfile: UserProfile = {
      id: athleteId,
      name: name.trim(),
      birthDate,
      age: safeAge,
      gender,
      level,
      weeklyFrequency,
      preferredDays,
      simuladoDayOfWeek,
      experience,
      maxRecentDistanceKm: typeof maxRecentDistanceKm === 'number' ? maxRecentDistanceKm : undefined,
      bestRecentDistance: knowsBestTime ? bestRecentDistance : undefined,
      bestRecentTime: knowsBestTime ? bestRecentTime : undefined,
      hasHealthCondition,
      healthConditionDetails: hasHealthCondition ? healthConditionDetails : undefined,
      hasPain,
      painLocations: hasPain ? painLocations : [],
      targetDistance,
      customDistanceKm:
        targetDistance === 'outro' && typeof customDistanceKm === 'number'
          ? customDistanceKm
          : undefined,
      goalType,
      targetTime:
        goalType === 'tempo_especifico'
          ? { hours: targetHours, minutes: targetMinutes, seconds: targetSeconds }
          : undefined,
      hasTargetDate,
      targetDate: hasTargetDate && targetDate ? targetDate : undefined,
      termsAccepted: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const vo2Test: VO2TestRecord = {
      id: `test_${athleteId}`,
      date: nowIso,
      protocol: vo2Preview.protocol,
      vo2max: vo2Preview.vo2max,
      classification: vo2Preview.classification,
      cooperDistanceMeters:
        'cooperDistanceMeters' in vo2Preview ? vo2Preview.cooperDistanceMeters : undefined,
      cooperAvgSpeedKmH:
        'cooperDistanceMeters' in vo2Preview ? vo2Preview.speedKmH : undefined,
      cooperPaceMinPerKm:
        'cooperDistanceMeters' in vo2Preview ? vo2Preview.pace : undefined,
      incrementalMaxSpeedKmH:
        'incrementalMaxSpeedKmH' in vo2Preview ? vo2Preview.incrementalMaxSpeedKmH : undefined,
      inclinePercent: vo2Mode === 'incremental' ? (incrementalIncline ? 1 : 0) : undefined,
      maxHeartRate: typeof maxHeartRate === 'number' ? maxHeartRate : undefined,
      notes:
        vo2Mode === 'direct'
          ? 'VO₂max informado diretamente pelo avaliador'
          : undefined,
    };

    // Uses the exact same training engine formula as the main user
    const plan = generateMacrocyclePlan(athleteProfile, vo2Test);

    const athleteRecord: AthleteRecord = {
      id: athleteId,
      profile: athleteProfile,
      vo2Test,
      plan,
      responsibilityAccepted: true,
      responsibilityAcceptedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    try {
      await saveAthlete(athleteRecord);
      setSavedAthlete(athleteRecord);
      onAthleteSaved(athleteRecord);
      setStep(6);
    } catch (err: any) {
      setSaveError(err?.message || 'Erro ao salvar cadastro do atleta no dispositivo.');
    }
  };

  const handleSharePDF = async () => {
    if (!savedAthlete) return;
    const res = await shareTrainingPlanPDF(
      savedAthlete.profile,
      savedAthlete.plan,
      savedAthlete.vo2Test,
      [savedAthlete.vo2Test]
    );
    if (res.status === 'shared') {
      setShareFeedback('Planilha PDF compartilhada com sucesso!');
    } else if (res.status === 'downloaded') {
      setShareFeedback('PDF baixado no dispositivo para compartilhamento.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md overflow-y-auto">
      <div className="max-w-xl mx-auto min-h-screen flex flex-col justify-between p-4 pt-[max(env(safe-area-inset-top,0px),1.25rem)] pb-[max(env(safe-area-inset-bottom,0px),2rem)]">
        {/* Top Modal Header */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b border-[#222222] pb-3">
            <div className="flex items-center space-x-2">
              <div className="w-8 h-8 rounded-xl bg-[#FF5500]/15 border border-[#FF5500]/40 flex items-center justify-center text-[#FF5500]">
                <UserPlus className="w-4 h-4" />
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-widest text-[#FF5500] font-mono font-bold block">
                  NOVO ATLETA ({currentAthletesCount}/{MAX_ATHLETES})
                </span>
                <h2 className="text-sm font-black text-white">CADASTRAR NOVO ATLETA</h2>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 bg-[#171717] hover:bg-[#242424] text-[#CCCCCC] hover:text-white rounded-xl border border-[#2a2a2a] transition-colors"
              aria-label="Fechar cadastro"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Progress Bar for Steps 1 to 5 */}
          {step >= 1 && step <= 5 && (
            <div>
              <div className="flex items-center justify-between text-xs text-[#AFAFAF] mb-1.5 font-mono">
                <span>ETAPA {step} DE 5</span>
                <span>{Math.round((step / 5) * 100)}%</span>
              </div>
              <div className="w-full bg-[#1c1c1c] h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-[#FF5500] h-full transition-all duration-300 ease-out"
                  style={{ width: `${(step / 5) * 100}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* STEP 0: MANDATORY RESPONSIBILITY DECLARATION */}
        {step === 0 && (
          <div className="flex-1 flex flex-col justify-between py-6 space-y-6">
            <div className="space-y-4">
              <div className="p-4 bg-[#1a120c] border border-[#FF5500]/50 rounded-2xl flex items-start space-x-3">
                <AlertTriangle className="w-6 h-6 text-[#FF5500] shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h3 className="text-sm font-black text-white uppercase tracking-wide">
                    Termo de Responsabilidade do Cadastro
                  </h3>
                  <p className="text-xs text-[#DDDDDD] leading-relaxed">
                    Ao cadastrar um novo atleta e gerar uma planilha individualizada, você declara que todas as informações inseridas (idade, histórico, limitações de saúde e resultado do teste de VO₂max) são <strong>fidedignas e verídicas</strong>.
                  </p>
                  <p className="text-xs text-amber-200/90 leading-relaxed">
                    Você assume integral responsabilidade pela veracidade dos dados fornecidos e pela montagem e orientação do treinamento gerado para este atleta.
                  </p>
                </div>
              </div>

              <div className="bg-[#111111] border border-[#262626] rounded-xl p-4 text-xs text-[#AFAFAF] leading-relaxed max-h-48 overflow-y-auto space-y-2">
                <p className="font-bold text-white uppercase text-[11px] tracking-wider">
                  AVISO LEGAL E FISIOLÓGICO
                </p>
                <p>{GENERAL_APP_DISCLAIMER}</p>
              </div>

              <label className="flex items-start space-x-3 p-4 bg-[#141414] border border-[#2c2c2c] rounded-2xl cursor-pointer hover:border-[#FF5500]/60 transition-colors">
                <input
                  id="new-athlete-responsibility-checkbox"
                  type="checkbox"
                  checked={responsibilityAccepted}
                  onChange={(e) => setResponsibilityAccepted(e.target.checked)}
                  className="w-5 h-5 mt-0.5 rounded border-[#333333] text-[#FF5500] focus:ring-[#FF5500] bg-[#222222] shrink-0"
                />
                <span className="text-xs font-bold text-white leading-relaxed select-none">
                  Assumo integral responsabilidade pela montagem deste treino com base em informações fidedignas e reais do atleta avaliado.
                </span>
              </label>
            </div>

            <div className="flex space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] text-xs"
              >
                CANCELAR
              </button>
              <button
                type="button"
                id="athlete-accept-responsibility-btn"
                disabled={!responsibilityAccepted}
                onClick={() => setStep(1)}
                className="flex-1 py-4 bg-[#FF5500] disabled:opacity-40 disabled:pointer-events-none hover:bg-[#FF6600] text-black font-black text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2"
              >
                <span>CONCORDAR E INICIAR CADASTRO</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 1: PERSONAL DATA & WEEKLY SCHEDULE */}
        {step === 1 && (
          <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-black text-white">DADOS DO ATLETA</h3>
                <p className="text-xs text-[#AFAFAF]">Informações base idênticas ao perfil principal.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Nome Completo ou Apelido do Atleta
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex: João Silva"
                  className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3.5 text-white placeholder-[#555555] focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider">
                      Data de Nascimento
                    </label>
                    {birthDate && (
                      <span className="text-xs font-mono font-bold text-[#FF5500] bg-[#1c1c1c] px-2 py-0.5 rounded border border-[#2a2a2a]">
                        {safeAge} anos
                      </span>
                    )}
                  </div>
                  <input
                    type="date"
                    max={new Date().toISOString().split('T')[0]}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#FF5500]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                    Gênero Biológico
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setGender('masculino')}
                      className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                        gender === 'masculino'
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                      }`}
                    >
                      Masculino
                    </button>
                    <button
                      type="button"
                      onClick={() => setGender('feminino')}
                      className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                        gender === 'feminino'
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                      }`}
                    >
                      Feminino
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Nível de Treinamento
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'iniciante', label: 'Iniciante' },
                    { id: 'intermediario', label: 'Intermediário' },
                    { id: 'avancado', label: 'Avançado' },
                  ].map((lvl) => (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => setLevel(lvl.id as RunnerLevel)}
                      className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                        level === lvl.id
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                      }`}
                    >
                      {lvl.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Frequência Semanal
                </label>
                <div className="grid grid-cols-6 gap-2">
                  {[1, 2, 3, 4, 5, 6].map((freq) => (
                    <button
                      key={freq}
                      type="button"
                      onClick={() => setWeeklyFrequency(freq as WeeklyFrequency)}
                      className={`py-3 text-sm font-extrabold rounded-xl border transition-all ${
                        weeklyFrequency === freq
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-white border-[#262626]'
                      }`}
                    >
                      {freq}x
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Dias preferidos ({preferredDays.length}/{weeklyFrequency} selecionados)
                </label>
                <div className="grid grid-cols-7 gap-1.5">
                  {daysLabels.map((label, idx) => {
                    const isSelected = preferredDays.includes(idx);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => togglePreferredDay(idx)}
                        className={`py-2.5 text-xs font-bold rounded-lg border transition-all ${
                          isSelected
                            ? 'bg-[#262626] text-[#FF5500] border-[#FF5500]'
                            : 'bg-[#111111] text-[#666666] border-[#1e1e1e]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 bg-[#141414] border border-[#FF5500]/30 rounded-2xl space-y-2.5">
                <label className="block text-xs font-extrabold text-white uppercase tracking-wider">
                  🏁 Dia do Simulado Semanal
                </label>
                <div className="grid grid-cols-7 gap-1">
                  {[
                    { id: 1, label: 'Seg' },
                    { id: 2, label: 'Ter' },
                    { id: 3, label: 'Qua' },
                    { id: 4, label: 'Qui' },
                    { id: 5, label: 'Sex' },
                    { id: 6, label: 'Sáb' },
                    { id: 0, label: 'Dom' },
                  ].map((d) => {
                    const isSelected = simuladoDayOfWeek === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSimuladoDayOfWeek(d.id);
                          if (!preferredDays.includes(d.id)) {
                            togglePreferredDay(d.id);
                          }
                        }}
                        className={`py-2.5 text-xs font-extrabold rounded-xl border transition-all ${
                          isSelected
                            ? 'bg-[#FF5500] text-black border-[#FF5500]'
                            : 'bg-[#181818] text-[#888888] border-[#262626]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(0)}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] flex items-center space-x-1.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>VOLTAR</span>
              </button>
              <button
                type="button"
                disabled={!name.trim()}
                onClick={() => setStep(2)}
                className="flex-1 py-4 bg-[#FF5500] disabled:opacity-40 disabled:pointer-events-none hover:bg-[#FF6600] text-black font-extrabold text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2"
              >
                <span>CONTINUAR</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: RUNNING HISTORY */}
        {step === 2 && (
          <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-black text-white">HISTÓRICO DE CORRIDA</h3>
                <p className="text-xs text-[#AFAFAF]">Para calibrar o volume semanal com segurança.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Há quanto tempo o atleta corre?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'comecei_agora', label: 'Começou agora' },
                    { id: 'menos_3_meses', label: 'Menos de 3 meses' },
                    { id: '3_6_meses', label: '3 a 6 meses' },
                    { id: '6_12_meses', label: '6 a 12 meses' },
                    { id: '1_2_anos', label: '1 a 2 anos' },
                    { id: 'mais_2_anos', label: 'Mais de 2 anos' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setExperience(item.id as RunningExperience)}
                      className={`py-3 px-3 text-left text-xs font-bold rounded-xl border transition-all ${
                        experience === item.id
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Maior distância recente percorrida (km)
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={maxRecentDistanceKm}
                  onChange={(e) =>
                    setMaxRecentDistanceKm(e.target.value ? Number(e.target.value) : '')
                  }
                  placeholder="Ex: 5.0 ou 10.0"
                  className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3.5 text-white placeholder-[#555555] focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[#AFAFAF] uppercase tracking-wider">
                    Melhor tempo recente
                  </label>
                  <button
                    type="button"
                    onClick={() => setKnowsBestTime(!knowsBestTime)}
                    className="text-xs text-[#FF5500] hover:underline"
                  >
                    {knowsBestTime ? 'Não informar' : 'Informar marca recente'}
                  </button>
                </div>

                {knowsBestTime && (
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={bestRecentDistance}
                      onChange={(e) => setBestRecentDistance(e.target.value)}
                      placeholder="Distância (ex: 5km)"
                      className="bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white placeholder-[#555555] text-xs focus:outline-none focus:border-[#FF5500]"
                    />
                    <input
                      type="text"
                      value={bestRecentTime}
                      onChange={(e) => setBestRecentTime(e.target.value)}
                      placeholder="Tempo (ex: 25:30)"
                      className="bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white placeholder-[#555555] text-xs focus:outline-none focus:border-[#FF5500]"
                    />
                  </div>
                )}
              </div>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] flex items-center space-x-1.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>VOLTAR</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="flex-1 py-4 bg-[#FF5500] hover:bg-[#FF6600] text-black font-extrabold text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2"
              >
                <span>CONTINUAR</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3: HEALTH & LIMITATIONS */}
        {step === 3 && (
          <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-black text-white">SAÚDE E LIMITAÇÕES</h3>
                <p className="text-xs text-[#AFAFAF]">Triagem preventiva do atleta.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Possui doença, condição de saúde ou limitação articular?
                </label>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <button
                    type="button"
                    onClick={() => setHasHealthCondition(false)}
                    className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                      !hasHealthCondition
                        ? 'bg-[#FF5500] text-black border-[#FF5500]'
                        : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasHealthCondition(true)}
                    className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                      hasHealthCondition
                        ? 'bg-[#FF5500] text-black border-[#FF5500]'
                        : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                    }`}
                  >
                    Sim
                  </button>
                </div>
                {hasHealthCondition && (
                  <textarea
                    value={healthConditionDetails}
                    onChange={(e) => setHealthConditionDetails(e.target.value)}
                    placeholder="Descreva brevemente a condição..."
                    rows={2}
                    className="w-full bg-[#141414] border border-[#262626] rounded-xl p-3 text-white text-xs placeholder-[#555555] focus:outline-none focus:border-[#FF5500]"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Sente dor durante ou após a corrida?
                </label>
                <div className="grid grid-cols-2 gap-3 mb-3">
                  <button
                    type="button"
                    onClick={() => setHasPain(false)}
                    className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                      !hasPain
                        ? 'bg-[#FF5500] text-black border-[#FF5500]'
                        : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                    }`}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    onClick={() => setHasPain(true)}
                    className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                      hasPain
                        ? 'bg-[#FF5500] text-black border-[#FF5500]'
                        : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                    }`}
                  >
                    Sim
                  </button>
                </div>

                {hasPain && (
                  <div className="grid grid-cols-3 gap-2">
                    {['joelho', 'quadril', 'tornozelo', 'pé', 'coluna', 'outro'].map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => togglePainLocation(loc)}
                        className={`py-2 text-xs font-bold rounded-lg border capitalize transition-all ${
                          painLocations.includes(loc)
                            ? 'bg-[#262626] text-[#FF5500] border-[#FF5500]'
                            : 'bg-[#141414] text-[#888888] border-[#222222]'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] flex items-center space-x-1.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>VOLTAR</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="flex-1 py-4 bg-[#FF5500] hover:bg-[#FF6600] text-black font-extrabold text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2"
              >
                <span>CONTINUAR</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 4: OBJECTIVE */}
        {step === 4 && (
          <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-black text-white">OBJETIVO DO ATLETA</h3>
                <p className="text-xs text-[#AFAFAF]">Distância alvo e meta de desempenho.</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Distância Alvo
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: '5km', label: '5 KM', sub: 'Velocidade & VO₂max' },
                    { id: '10km', label: '10 KM', sub: 'Limiar & Volume' },
                    { id: 'outro', label: 'OUTRA DISTÂNCIA', sub: 'Personalizado' },
                  ].map((dist) => (
                    <button
                      key={dist.id}
                      type="button"
                      onClick={() => setTargetDistance(dist.id as TargetDistance)}
                      className={`p-3 text-left rounded-xl border transition-all ${
                        dist.id === 'outro' ? 'col-span-2 ' : ''
                      }${
                        targetDistance === dist.id
                          ? 'bg-[#1c1c1c] border-[#FF5500] text-white shadow-md'
                          : 'bg-[#141414] border-[#262626] text-[#AFAFAF]'
                      }`}
                    >
                      <div
                        className={`font-extrabold text-sm ${
                          targetDistance === dist.id ? 'text-[#FF5500]' : 'text-white'
                        }`}
                      >
                        {dist.label}
                      </div>
                      <div className="text-[10px] text-[#888888]">{dist.sub}</div>
                    </button>
                  ))}
                </div>

                {targetDistance === 'outro' && (
                  <div className="mt-3">
                    <input
                      type="number"
                      step="0.5"
                      min="1"
                      value={customDistanceKm}
                      onChange={(e) =>
                        setCustomDistanceKm(e.target.value ? Number(e.target.value) : '')
                      }
                      placeholder="Distância em km (ex: 8)"
                      className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white placeholder-[#555555] text-xs focus:outline-none focus:border-[#FF5500]"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  Meta de Desempenho
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'completar', label: 'Completar' },
                    { id: 'melhorar_tempo', label: 'Evoluir' },
                    { id: 'tempo_especifico', label: 'Tempo Fixo' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setGoalType(item.id as TargetGoalType)}
                      className={`py-3 text-xs font-bold rounded-xl border transition-all ${
                        goalType === item.id
                          ? 'bg-[#FF5500] text-black border-[#FF5500]'
                          : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {goalType === 'tempo_especifico' && (
                  <div className="grid grid-cols-3 gap-2 mt-3">
                    <div>
                      <span className="text-[10px] text-[#777777] block mb-1">Horas</span>
                      <input
                        type="number"
                        min="0"
                        max="10"
                        value={targetHours}
                        onChange={(e) => setTargetHours(Number(e.target.value))}
                        className="w-full bg-[#141414] border border-[#262626] rounded-lg p-2 text-center text-white text-xs"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-[#777777] block mb-1">Minutos</span>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={targetMinutes}
                        onChange={(e) => setTargetMinutes(Number(e.target.value))}
                        className="w-full bg-[#141414] border border-[#262626] rounded-lg p-2 text-center text-white text-xs"
                      />
                    </div>
                    <div>
                      <span className="text-[10px] text-[#777777] block mb-1">Segundos</span>
                      <input
                        type="number"
                        min="0"
                        max="59"
                        value={targetSeconds}
                        onChange={(e) => setTargetSeconds(Number(e.target.value))}
                        className="w-full bg-[#141414] border border-[#262626] rounded-lg p-2 text-center text-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-[#AFAFAF] uppercase tracking-wider">
                    Data-alvo da prova
                  </label>
                  <button
                    type="button"
                    onClick={() => setHasTargetDate(!hasTargetDate)}
                    className="text-xs text-[#FF5500] hover:underline"
                  >
                    {hasTargetDate ? 'Sem data fixa' : 'Informar data'}
                  </button>
                </div>
                {hasTargetDate && (
                  <input
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white text-xs focus:outline-none focus:border-[#FF5500]"
                  />
                )}
              </div>
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] flex items-center space-x-1.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>VOLTAR</span>
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="flex-1 py-4 bg-[#FF5500] hover:bg-[#FF6600] text-black font-extrabold text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2"
              >
                <span>CONTINUAR PARA VO₂MAX</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 5: VO2MAX DATA & LIVE CALCULATION */}
        {step === 5 && (
          <div className="flex-1 flex flex-col justify-between py-4 space-y-6">
            <div className="space-y-5">
              <div>
                <h3 className="text-xl font-black text-white flex items-center space-x-2">
                  <Gauge className="w-5 h-5 text-[#FF5500]" />
                  <span>AVALIAÇÃO DE VO₂MAX</span>
                </h3>
                <p className="text-xs text-[#AFAFAF] mt-1">
                  Calculado com as mesmas fórmulas fisiológicas do sistema para gerar a planilha de 4 semanas.
                </p>
              </div>

              {/* Protocol Selector */}
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'cooper', label: 'Cooper (12m)' },
                  { id: 'incremental', label: 'Esteira (Inc.)' },
                  { id: 'direct', label: 'VO₂ Direto' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setVo2Mode(m.id as Vo2InputMode)}
                    className={`py-3 px-2 text-xs font-bold rounded-xl border transition-all ${
                      vo2Mode === m.id
                        ? 'bg-[#FF5500] text-black border-[#FF5500]'
                        : 'bg-[#141414] text-[#AFAFAF] border-[#262626]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {vo2Mode === 'cooper' && (
                <div className="p-4 bg-[#141414] border border-[#262626] rounded-2xl space-y-3">
                  <label className="block text-xs font-bold text-white uppercase">
                    Distância percorrida em 12 minutos (metros)
                  </label>
                  <input
                    type="number"
                    min="600"
                    max="5000"
                    value={cooperDistanceMeters}
                    onChange={(e) =>
                      setCooperDistanceMeters(e.target.value ? Number(e.target.value) : '')
                    }
                    placeholder="Ex: 2400"
                    className="w-full bg-[#0e0e0e] border border-[#333333] rounded-xl px-4 py-3 text-white font-mono text-lg font-bold focus:outline-none focus:border-[#FF5500]"
                  />
                  <p className="text-[11px] text-[#888888]">
                    Fórmula aplicada: VO₂max = (Distância - 504) / 45
                  </p>
                </div>
              )}

              {vo2Mode === 'incremental' && (
                <div className="p-4 bg-[#141414] border border-[#262626] rounded-2xl space-y-3">
                  <label className="block text-xs font-bold text-white uppercase">
                    Último estágio completo na esteira (km/h)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="3"
                    max="22"
                    value={incrementalSpeedKmH}
                    onChange={(e) =>
                      setIncrementalSpeedKmH(e.target.value ? Number(e.target.value) : '')
                    }
                    placeholder="Ex: 14"
                    className="w-full bg-[#0e0e0e] border border-[#333333] rounded-xl px-4 py-3 text-white font-mono text-lg font-bold focus:outline-none focus:border-[#FF5500]"
                  />
                  <label className="flex items-center space-x-2 text-xs text-[#CCCCCC] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={incrementalIncline}
                      onChange={(e) => setIncrementalIncline(e.target.checked)}
                      className="rounded border-[#333333] bg-[#222222] text-[#FF5500]"
                    />
                    <span>Inclinação de 1% aplicada no teste</span>
                  </label>
                </div>
              )}

              {vo2Mode === 'direct' && (
                <div className="p-4 bg-[#141414] border border-[#262626] rounded-2xl space-y-3">
                  <label className="block text-xs font-bold text-white uppercase">
                    Valor de VO₂max do atleta (ml/kg/min)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="15"
                    max="90"
                    value={directVo2max}
                    onChange={(e) =>
                      setDirectVo2max(e.target.value ? Number(e.target.value) : '')
                    }
                    placeholder="Ex: 48.3"
                    className="w-full bg-[#0e0e0e] border border-[#333333] rounded-xl px-4 py-3 text-white font-mono text-lg font-bold focus:outline-none focus:border-[#FF5500]"
                  />
                  <p className="text-[11px] text-[#888888]">
                    VAM estimada pela conversão metabólica: VO₂max / 3,5
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#AFAFAF] uppercase tracking-wider mb-2">
                  FC Máxima medida no teste (opcional - bpm)
                </label>
                <input
                  type="number"
                  min="100"
                  max="230"
                  value={maxHeartRate}
                  onChange={(e) => setMaxHeartRate(e.target.value ? Number(e.target.value) : '')}
                  placeholder="Ex: 188"
                  className="w-full bg-[#141414] border border-[#262626] rounded-xl px-4 py-3 text-white text-xs focus:outline-none focus:border-[#FF5500]"
                />
              </div>

              {/* Live Calculation Preview */}
              {vo2Preview && (
                <div className="p-4 bg-[#111111] border border-[#FF5500]/50 rounded-2xl space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-widest text-[#FF5500] font-mono font-bold">
                      RESULTADO CALCULADO
                    </span>
                    <span className="px-2.5 py-0.5 bg-[#202020] text-[#FF5500] text-[10px] font-black rounded-lg uppercase">
                      {vo2Preview.classification}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 bg-[#171717] rounded-xl">
                      <div className="text-[10px] text-[#777777] uppercase font-bold">VO₂max</div>
                      <div className="text-base font-black text-white font-mono">
                        {vo2Preview.vo2max.toFixed(2)}
                      </div>
                      <div className="text-[9px] text-[#888888]">ml/kg/min</div>
                    </div>
                    <div className="p-2.5 bg-[#171717] rounded-xl">
                      <div className="text-[10px] text-[#777777] uppercase font-bold">VAM</div>
                      <div className="text-base font-black text-[#FF5500] font-mono">
                        {vo2Preview.speedKmH.toFixed(1)}
                      </div>
                      <div className="text-[9px] text-[#888888]">km/h</div>
                    </div>
                    <div className="p-2.5 bg-[#171717] rounded-xl">
                      <div className="text-[10px] text-[#777777] uppercase font-bold">Pace VAM</div>
                      <div className="text-sm font-black text-white font-mono mt-0.5">
                        {vo2Preview.pace}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {saveError && (
                <div className="p-3 bg-red-950/50 border border-red-700 rounded-xl text-xs text-red-200">
                  {saveError}
                </div>
              )}
            </div>

            <div className="flex space-x-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="py-4 px-5 bg-[#141414] hover:bg-[#202020] text-[#CCCCCC] font-bold rounded-xl border border-[#262626] flex items-center space-x-1.5 text-xs"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>VOLTAR</span>
              </button>
              <button
                type="button"
                id="save-new-athlete-btn"
                disabled={!vo2Preview}
                onClick={handleSaveNewAthlete}
                className="flex-1 py-4 bg-[#FF5500] disabled:opacity-40 disabled:pointer-events-none hover:bg-[#FF6600] text-black font-black text-xs tracking-wider uppercase rounded-xl flex items-center justify-center space-x-2 shadow-lg shadow-[#FF5500]/25"
              >
                <span>SALVAR E GERAR PLANILHA</span>
                <Check className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 6: SAVED CONFIRMATION + PDF DOWNLOAD & SHARE */}
        {step === 6 && savedAthlete && (
          <div className="flex-1 flex flex-col justify-between py-6 space-y-6">
            <div className="space-y-5">
              <div className="p-6 bg-[#111111] border border-emerald-700/50 rounded-3xl text-center space-y-3">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400 mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-black text-white">ATLETA CADASTRADO!</h3>
                <p className="text-xs text-[#AFAFAF]">
                  Os dados de <strong className="text-white">{savedAthlete.profile.name}</strong> foram armazenados no dispositivo e a planilha de 4 semanas já está pronta.
                </p>
              </div>

              <div className="p-4 bg-[#141414] border border-[#262626] rounded-2xl space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#888888]">Objetivo:</span>
                  <span className="text-white font-bold uppercase">
                    {savedAthlete.profile.targetDistance} ({savedAthlete.plan.targetDistanceKm} km)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#888888]">VO₂max / Classificação:</span>
                  <span className="text-[#FF5500] font-mono font-bold">
                    {savedAthlete.vo2Test.vo2max.toFixed(2)} ml/kg/min ({savedAthlete.vo2Test.classification})
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#888888]">Frequência & Ciclo:</span>
                  <span className="text-white font-bold">
                    {savedAthlete.profile.weeklyFrequency}x/semana • {savedAthlete.plan.totalWeeks} semanas
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() =>
                    generateTrainingPlanPDF(
                      savedAthlete.profile,
                      savedAthlete.plan,
                      savedAthlete.vo2Test,
                      [savedAthlete.vo2Test]
                    )
                  }
                  className="py-3.5 px-4 bg-[#1a1a1a] hover:bg-[#242424] border border-[#333333] text-white font-bold text-xs rounded-xl flex items-center justify-center space-x-2"
                >
                  <Download className="w-4 h-4 text-[#FF5500]" />
                  <span>BAIXAR PLANILHA PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleSharePDF}
                  className="py-3.5 px-4 bg-[#FF5500] hover:bg-[#FF6600] text-black font-black text-xs rounded-xl flex items-center justify-center space-x-2 shadow-lg shadow-[#FF5500]/20"
                >
                  <Share2 className="w-4 h-4" />
                  <span>COMPARTILHAR PDF</span>
                </button>
              </div>

              {shareFeedback && (
                <div className="p-3 bg-[#161616] border border-[#2a2a2a] rounded-xl text-xs text-emerald-400 text-center font-medium">
                  {shareFeedback}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onClose}
              className="w-full py-4 bg-[#171717] hover:bg-[#222222] text-white font-bold text-xs uppercase tracking-wider rounded-xl border border-[#2e2e2e] flex items-center justify-center space-x-2"
            >
              <ShieldCheck className="w-4 h-4 text-[#FF5500]" />
              <span>VOLTAR PARA MEU PERFIL</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

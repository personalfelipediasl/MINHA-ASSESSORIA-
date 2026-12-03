import { jsPDF } from 'jspdf';
import { UserProfile, TrainingPlan, VO2TestRecord, WorkoutSession } from '../types';
import { speedToPace } from '../calculations/vo2Calculator';
import { calculatePaceZones, getVAMFromTest, calculateTanakaMaxHR } from '../calculations/paceCalculator';

/**
 * Sanitizes text for jsPDF built-in Helvetica (WinAnsiEncoding / Windows-1252).
 * Prevents characters outside WinAnsi (such as subscripts "₂", emojis "🏁", arrows, etc.)
 * from forcing jsPDF into UTF-16BE mode and corrupting accented Portuguese characters.
 */
function sanitizePdfText(raw: string | number | undefined | null): string {
  if (raw === undefined || raw === null) return '';
  let text = String(raw).normalize('NFC');

  // Convert subscripts/superscripts into readable ASCII digits
  const subSupMap: Record<string, string> = {
    '₀': '0',
    '₁': '1',
    '₂': '2',
    '₃': '3',
    '₄': '4',
    '₅': '5',
    '₆': '6',
    '₇': '7',
    '₈': '8',
    '₉': '9',
    '⁰': '0',
    '¹': '1',
    '²': '2',
    '³': '3',
    '⁴': '4',
    '⁵': '5',
    '⁶': '6',
    '⁷': '7',
    '⁸': '8',
    '⁹': '9',
  };
  text = text.replace(/[₀-₉⁰¹²³⁴-⁹]/g, (ch) => subSupMap[ch] ?? '');

  // Replace common Unicode punctuation/symbols with WinAnsi-safe equivalents
  text = text
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2212]/g, '-')
    .replace(/→/g, '->')
    .replace(/←/g, '<-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/≈/g, '~')
    .replace(/[★☆]/g, '*')
    .replace(/[✓✔☑]/g, '[OK]')
    .replace(/[✕✖]/g, 'x');

  // Remove surrogate pairs (emojis like 🏁, 🔥, ⚡, etc.) and variation selectors
  text = text.replace(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g, '');
  text = text.replace(/[\uFE00-\uFE0F\u200D]/g, '');

  // Keep only characters supported by PDF WinAnsiEncoding:
  // ASCII printable (0x20-0x7E), Latin-1 Supplement (0xA0-0xFF), and WinAnsi extras (0x2013, 0x2014, 0x2018-0x201A, 0x201C-0x201E, 0x2022, 0x2026, 0x20AC, 0x2122)
  const allowedExtras = new Set([
    0x2013, // –
    0x2014, // —
    0x2018, // ‘
    0x2019, // ’
    0x201a, // ‚
    0x201c, // “
    0x201d, // ”
    0x201e, // „
    0x2022, // •
    0x2026, // …
    0x20ac, // €
    0x2122, // ™
  ]);

  let cleaned = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (
      (code >= 0x20 && code <= 0x7e) ||
      (code >= 0xa0 && code <= 0xff) ||
      allowedExtras.has(code) ||
      code === 0x0a
    ) {
      cleaned += text[i];
    }
  }

  // Collapse double spaces caused by stripped emojis while keeping intentional spacing tidy
  return cleaned.replace(/[ \t]{2,}/g, ' ').trim();
}

/**
 * Extracts and calculates detailed speeds, paces and stimulus breakdown for continuous and interval sessions.
 */
function getSessionExecutionDetails(session: WorkoutSession, refSpeedKmH: number) {
  const isInterval =
    session.workoutType === 'treino_intervalado' ||
    session.workoutType === 'fartlek' ||
    session.workoutType === 'treino_limiar';

  const workSteps = session.steps?.filter((s) => s.type === 'work') || [];
  const recoverySteps = session.steps?.filter((s) => s.type === 'recovery') || [];
  const warmupStep = session.steps?.find((s) => s.type === 'warmup');
  const cooldownStep = session.steps?.find((s) => s.type === 'cooldown');

  const warmupSpeed = warmupStep?.targetSpeedKmH || Number((refSpeedKmH * 0.7).toFixed(1));
  const warmupPace = warmupStep?.targetPaceMinPerKm || speedToPace(warmupSpeed);
  const warmupDurMin = Math.round((warmupStep?.durationSeconds || 300) / 60);

  const cooldownSpeed = cooldownStep?.targetSpeedKmH || Number((refSpeedKmH * 0.55).toFixed(1));
  const cooldownPace = cooldownStep?.targetPaceMinPerKm || speedToPace(cooldownSpeed);
  const cooldownDurMin = Math.round((cooldownStep?.durationSeconds || 180) / 60);

  if (isInterval) {
    const workCount = Math.max(1, workSteps.length);
    const firstWork = workSteps[0];
    const workDurSec = firstWork?.durationSeconds || 180;
    const workDurMin = Math.floor(workDurSec / 60);
    const workDurRestSec = workDurSec % 60;
    const workTimeStr = workDurRestSec > 0 ? `${workDurMin}min${workDurRestSec}s` : `${workDurMin}:00 min`;

    const workSpeed = firstWork?.targetSpeedKmH || Number((refSpeedKmH * 0.98).toFixed(1));
    const workPace = firstWork?.targetPaceMinPerKm || speedToPace(workSpeed);
    const workIntensity = firstWork?.intensityDescription || '95-100% VAM';

    const firstRec = recoverySteps[0];
    const recDurSec = firstRec?.durationSeconds || 120;
    const recDurMin = Math.floor(recDurSec / 60);
    const recDurRestSec = recDurSec % 60;
    const recTimeStr = recDurRestSec > 0 ? `${recDurMin}min${recDurRestSec}s` : `${recDurMin}:00 min`;

    const recSpeed = firstRec?.targetSpeedKmH || Number((refSpeedKmH * 0.55).toFixed(1));
    const recPace = firstRec?.targetPaceMinPerKm || speedToPace(recSpeed);

    // Global session average speed calculation
    const avgSpeed = Number(
      (
        (session.estimatedDistanceKm / Math.max(0.1, session.estimatedDurationMin / 60))
      ).toFixed(1)
    );
    const avgPace = speedToPace(avgSpeed);

    return {
      isInterval: true as const,
      workCount,
      workTimeStr,
      workSpeed,
      workPace,
      workIntensity,
      recTimeStr,
      recSpeed,
      recPace,
      warmupSpeed,
      warmupPace,
      warmupDurMin,
      cooldownSpeed,
      cooldownPace,
      cooldownDurMin,
      avgSpeed,
      avgPace,
    };
  }

  // Continuous run
  const firstWork = workSteps[0];
  const targetSpeed = firstWork?.targetSpeedKmH || Number((refSpeedKmH * 0.72).toFixed(1));
  const minSpeed = Number((targetSpeed * 0.97).toFixed(1));
  const maxSpeed = Number((targetSpeed * 1.03).toFixed(1));
  const targetPace = firstWork?.targetPaceMinPerKm || speedToPace(targetSpeed);
  const minPaceClean = speedToPace(maxSpeed).replace(' /km', '');
  const maxPaceClean = speedToPace(minSpeed).replace(' /km', '');

  return {
    isInterval: false as const,
    targetSpeed,
    speedRange: `${minSpeed} a ${maxSpeed} km/h`,
    targetPace,
    paceRange: `${minPaceClean} a ${maxPaceClean} /km`,
    warmupSpeed,
    warmupPace,
    warmupDurMin,
    cooldownSpeed,
    cooldownPace,
    cooldownDurMin,
  };
}

function buildTrainingPlanPDFDoc(
  profile: UserProfile,
  plan: TrainingPlan,
  latestTest?: VO2TestRecord | null,
  _allTests: VO2TestRecord[] = []
) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();   // 210 mm
  const pageHeight = doc.internal.pageSize.getHeight(); // 297 mm
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;          // 186 mm
  const bottomSafeLimit = pageHeight - 16;              // 281 mm
  let y = 14;
  let pageNumber = 1;

  // Safe wrappers that guarantee WinAnsi sanitization before measuring or drawing
  const safeSplit = (text: string, maxWidth: number): string[] => {
    const clean = sanitizePdfText(text);
    if (!clean) return [''];
    return doc.splitTextToSize(clean, maxWidth);
  };

  const safeText = (
    text: string | string[],
    xPos: number,
    yPos: number,
    options?: Parameters<jsPDF['text']>[3]
  ) => {
    const clean = Array.isArray(text)
      ? text.map((line) => sanitizePdfText(line))
      : sanitizePdfText(text);
    doc.text(clean, xPos, yPos, options);
  };

  const vam = getVAMFromTest(latestTest);
  const effectiveRefSpeed = plan.referenceSpeedKmH || vam || 10.0;
  const maxHR = calculateTanakaMaxHR(profile.age);
  const paceZones = calculatePaceZones(latestTest, profile.age);

  const drawPageFooter = () => {
    doc.setDrawColor(225, 225, 225);
    doc.line(margin, pageHeight - 12, pageWidth - margin, pageHeight - 12);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    safeText(
      'Minha Assessoria — Planilha de Corrida Individualizada | Prescrição Fisiológica por: Felipe Dias Lopes F.',
      margin,
      pageHeight - 7.5
    );
    safeText(`Página ${pageNumber}`, pageWidth - margin, pageHeight - 7.5, { align: 'right' });
  };

  const drawMiniHeader = () => {
    doc.setFillColor(20, 20, 20);
    doc.rect(0, 0, pageWidth, 10, 'F');
    doc.setFillColor(255, 85, 0);
    doc.rect(0, 9.5, pageWidth, 0.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(255, 255, 255);
    const headerLines = safeSplit(
      `MINHA ASSESSORIA • ATLETA: ${profile.name.toUpperCase()} • OBJETIVO: ${profile.targetDistance.toUpperCase()}`,
      contentWidth
    );
    safeText(headerLines[0], margin, 6.5);
    y = 16;
  };

  const checkPageBreak = (neededHeight: number) => {
    if (y + neededHeight > bottomSafeLimit) {
      drawPageFooter();
      doc.addPage();
      pageNumber += 1;
      y = 16;
      drawMiniHeader();
    }
  };

  // ==========================================
  // PAGE 1: HEADER, PROFILE & PHYSIOLOGY
  // ==========================================

  // Header Banner
  doc.setFillColor(18, 18, 18);
  doc.rect(0, 0, pageWidth, 32, 'F');

  // Orange Accent Stripe
  doc.setFillColor(255, 85, 0);
  doc.rect(0, 31, pageWidth, 1.8, 'F');

  // Title
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  safeText('MINHA ASSESSORIA', margin, 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(210, 210, 210);
  safeText('Planilha de Treinamento Individualizado com Velocidades e Paces', margin, 21);
  safeText(
    `Data de Emissão: ${new Date().toLocaleDateString('pt-BR')} • FCmax Estimada: ${maxHR} bpm`,
    margin,
    26.5
  );

  doc.setTextColor(255, 85, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  safeText('PRESCRIÇÃO CIENTÍFICA', pageWidth - margin, 17, { align: 'right' });

  y = 38;

  // 1. Runner Profile Box (dynamic height so text never overflows)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  const profileTitleLines = safeSplit(`ATLETA: ${profile.name.toUpperCase()}`, contentWidth - 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const profileRow1Lines = safeSplit(
    `Idade: ${profile.age} anos  |  Gênero: ${profile.gender === 'masculino' ? 'Masculino' : 'Feminino'}  |  Nível: ${profile.level.toUpperCase()}  |  Frequência: ${profile.weeklyFrequency}x por semana`,
    contentWidth - 8
  );
  const targetDateStr =
    profile.hasTargetDate && profile.targetDate
      ? `  |  Data da Prova: ${new Date(profile.targetDate).toLocaleDateString('pt-BR')}`
      : '';
  const targetDistLabel =
    profile.targetDistance === 'outro' && profile.customDistanceKm
      ? `${profile.customDistanceKm} KM`
      : profile.targetDistance.toUpperCase();
  const profileRow2Lines = safeSplit(
    `Objetivo: ${targetDistLabel} (${plan.targetDistanceKm} km)  |  Ciclo: ${plan.totalWeeks} semanas${targetDateStr}`,
    contentWidth - 8
  );

  const profileBoxHeight =
    6 + profileTitleLines.length * 4.5 + profileRow1Lines.length * 4 + profileRow2Lines.length * 4 + 2;

  doc.setFillColor(246, 246, 246);
  doc.roundedRect(margin, y, contentWidth, profileBoxHeight, 1.5, 1.5, 'F');
  doc.setDrawColor(225, 225, 225);
  doc.roundedRect(margin, y, contentWidth, profileBoxHeight, 1.5, 1.5, 'S');

  let boxY = y + 5.5;
  doc.setTextColor(20, 20, 20);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  safeText(profileTitleLines, margin + 4, boxY);
  boxY += profileTitleLines.length * 4.5 + 0.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  safeText(profileRow1Lines, margin + 4, boxY);
  boxY += profileRow1Lines.length * 4 + 0.5;
  safeText(profileRow2Lines, margin + 4, boxY);

  y += profileBoxHeight + 4;

  // 2. Physiological Reference Box (dynamic height)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  let physioRow1Lines: string[];
  let physioRow2Lines: string[];

  if (latestTest) {
    const testDate = new Date(latestTest.date).toLocaleDateString('pt-BR');
    const isCooper = latestTest.protocol === 'cooper';
    const protocolName = isCooper ? 'Teste de Cooper (12 min)' : 'Teste Incremental (Esteira)';
    const cooperDetails =
      isCooper && latestTest.cooperDistanceMeters
        ? `  |  Distância no teste: ${latestTest.cooperDistanceMeters}m (Pace: ${latestTest.cooperPaceMinPerKm || speedToPace(vam)})`
        : '';

    physioRow1Lines = safeSplit(
      `VO2max: ${latestTest.vo2max.toFixed(2)} ml/kg/min  |  Classificação: ${latestTest.classification.toUpperCase()}  |  VAM Referência: ${vam.toFixed(1)} km/h (${speedToPace(vam)})`,
      contentWidth - 8
    );
    physioRow2Lines = safeSplit(
      `Protocolo Executado: ${protocolName} (${testDate})${cooperDetails}`,
      contentWidth - 8
    );
  } else {
    physioRow1Lines = safeSplit(
      `VO2max Estimado: ${(effectiveRefSpeed * 3.5).toFixed(1)} ml/kg/min (Provisório)  |  VAM Referência: ${effectiveRefSpeed.toFixed(1)} km/h (${speedToPace(effectiveRefSpeed)})`,
      contentWidth - 8
    );
    physioRow2Lines = safeSplit(
      'Atenção: Recomendamos realizar o Teste de Cooper (12 min) para calibrar as velocidades individuais com precisão máxima.',
      contentWidth - 8
    );
  }

  const physioBoxHeight =
    7 + physioRow1Lines.length * 4 + physioRow2Lines.length * 4 + 3;

  doc.setFillColor(238, 242, 247);
  doc.roundedRect(margin, y, contentWidth, physioBoxHeight, 1.5, 1.5, 'F');
  doc.setDrawColor(200, 215, 230);
  doc.roundedRect(margin, y, contentWidth, physioBoxHeight, 1.5, 1.5, 'S');

  let physioY = y + 5.5;
  doc.setTextColor(255, 85, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  safeText('CALIBRAÇÃO FISIOLÓGICA & VELOCIDADE AERÓBICA MÁXIMA (VAM)', margin + 4, physioY);
  physioY += 5.5;

  doc.setTextColor(30, 30, 30);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  safeText(physioRow1Lines, margin + 4, physioY);
  physioY += physioRow1Lines.length * 4 + 0.5;
  safeText(physioRow2Lines, margin + 4, physioY);

  y += physioBoxHeight + 5;

  // 3. Training Pace Zones Quick Table (Z1 - Z5)
  doc.setFillColor(18, 18, 18);
  doc.roundedRect(margin, y, contentWidth, 6, 1, 1, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  safeText('TABELA DE REFERÊNCIA DAS ZONAS DE RITMO E VELOCIDADE (Z1 A Z5)', margin + 3, y + 4.2);

  y += 7;

  // Clean column coordinates inside margin (12) .. margin + contentWidth (198)
  const colZonaX = margin + 2;      // 14 (width ~13)
  const colNomeX = margin + 16;     // 28 (width ~42)
  const colVelX = margin + 62;      // 74 (width ~34)
  const colPaceX = margin + 98;     // 110 (width ~40)
  const colHrX = margin + 140;      // 152 (width ~44 -> ends at 196, inside 198!)

  // Table header
  doc.setFillColor(235, 235, 235);
  doc.rect(margin, y, contentWidth, 5.5, 'F');
  doc.setTextColor(40, 40, 40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  safeText('ZONA', colZonaX, y + 3.8);
  safeText('NOME / OBJETIVO', colNomeX, y + 3.8);
  safeText('VELOCIDADE', colVelX, y + 3.8);
  safeText('PACE RECOMENDADO', colPaceX, y + 3.8);
  safeText('FAIXA CARDÍACA', colHrX, y + 3.8);

  y += 5.5;

  paceZones.forEach((z) => {
    doc.setFillColor(252, 252, 252);
    doc.rect(margin, y, contentWidth, 5.4, 'F');
    doc.setDrawColor(230, 230, 230);
    doc.line(margin, y + 5.4, margin + contentWidth, y + 5.4);

    doc.setTextColor(255, 85, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    safeText(z.zone, colZonaX, y + 3.8);

    doc.setTextColor(40, 40, 40);
    doc.setFont('helvetica', 'bold');
    const shortNameLines = safeSplit(z.shortName, 42);
    safeText(shortNameLines[0], colNomeX, y + 3.8);

    doc.setFont('helvetica', 'normal');
    // z.speedRangeKmH already includes "km/h"
    safeText(z.speedRangeKmH, colVelX, y + 3.8);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 20, 20);
    // Format pace range cleanly without duplicate "/km"
    const cleanPaceRange = `${z.paceRangeClean.replace(/ \/km/g, '')} /km`;
    safeText(cleanPaceRange, colPaceX, y + 3.8);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    const cleanHrText = `${z.hrPercentClean.replace(/ - /g, '-')} (${z.estimatedHR.replace(/ - /g, '-')})`;
    const hrLines = safeSplit(cleanHrText, 44);
    safeText(hrLines[0], colHrX, y + 3.8);

    y += 5.4;
  });

  y += 6;

  // ==========================================
  // 4. DETAILED WEEKLY MICROCYCLES & WORKOUTS
  // ==========================================
  checkPageBreak(16);
  doc.setTextColor(18, 18, 18);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  safeText('PRESCRIÇÃO DETALHADA DAS SESSÕES DE TREINO', margin, y);
  y += 5;

  // Print all planned weeks with complete details and strict boundary wrapping
  plan.weeks.forEach((week) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    const weekBannerLines = safeSplit(
      `SEMANA ${week.weekNumber} — FASE ${week.phaseName.toUpperCase()}  |  Volume Alvo: ${week.targetVolumeKm} km (~${week.targetDurationMin} min)  |  ${week.focus}`,
      contentWidth - 6
    );
    const weekBannerHeight = 3.2 + weekBannerLines.length * 3.8;

    checkPageBreak(weekBannerHeight + 22);

    // Week Banner
    doc.setFillColor(22, 22, 22);
    doc.roundedRect(margin, y, contentWidth, weekBannerHeight, 1, 1, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    safeText(weekBannerLines, margin + 3, y + 4.4);

    y += weekBannerHeight + 2;

    // Sessions for this week
    week.sessions.forEach((session) => {
      const isRest = session.isRestDay;
      const isSimulado = session.isSimulado;
      const details = getSessionExecutionDetails(session, effectiveRefSpeed);

      if (isRest) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        const restTitleLines = safeSplit(`${session.dayName}: ${session.title}`, contentWidth - 10);

        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        const restLines = safeSplit(
          session.executionGuidance ||
            'Descanso total ou recuperação passiva. Hidratação adequada, sono reparador e regeneração neuromuscular.',
          contentWidth - 10
        );

        const cardHeight = 4 + restTitleLines.length * 3.8 + restLines.length * 3.4 + 2;
        checkPageBreak(cardHeight + 2.5);

        // Card Background
        doc.setFillColor(249, 249, 249);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1, 1, 'F');
        doc.setDrawColor(230, 230, 230);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1, 1, 'S');

        // Left Accent Strip
        doc.setFillColor(180, 180, 180);
        doc.rect(margin, y, 2.5, cardHeight, 'F');

        // Header
        doc.setTextColor(50, 50, 50);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        safeText(restTitleLines, margin + 5, y + 4.6);

        // Rest guidance text
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(110, 110, 110);
        safeText(restLines, margin + 5, y + 4.6 + restTitleLines.length * 3.8 + 0.5);

        y += cardHeight + 2.5;
        return;
      }

      // Non-rest sessions (Interval, Simulado, Continuous)
      // Pre-measure ALL text blocks so nothing can ever overflow the box or page!
      const innerWidth = contentWidth - 10; // 176 mm (margin+5 .. margin+contentWidth-5)
      const innerBoxWidth = contentWidth - 9; // 177 mm
      const innerBoxTextWidth = innerBoxWidth - 4; // 173 mm

      // Session Header: split left title (max ~94mm) and right metadata (max ~78mm)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      const metaText = `${session.estimatedDistanceKm} km  |  ~${session.estimatedDurationMin} min  |  ${session.intensityLabel}`;
      const metaLines = safeSplit(metaText, 78);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      const titleMaxW = metaLines.length === 1 ? Math.max(82, innerWidth - Math.min(82, doc.getTextWidth(sanitizePdfText(metaText)) + 6)) : 94;
      const titleLines = safeSplit(`${session.dayName}: ${session.title}`, titleMaxW);
      const headerRows = Math.max(titleLines.length, metaLines.length);
      const headerBlockHeight = headerRows * 3.8 + 1.5;

      // Inner Highlight Box content
      let boxLines1: string[] = [];
      let boxLines2: string[] = [];
      let innerBoxHeight = 0;

      if (details.isInterval) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        boxLines1 = safeSplit(
          `TIROS / ESTÍMULOS: ${details.workCount}x de ${details.workTimeStr}  @  Velocidade: ${details.workSpeed} km/h  |  Pace: ${details.workPace}`,
          innerBoxTextWidth
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        boxLines2 = safeSplit(
          `PAUSA ATIVA: ${details.recTimeStr} trote leve  @  Velocidade: ${details.recSpeed} km/h  |  Pace: ${details.recPace}`,
          innerBoxTextWidth
        );

        innerBoxHeight = 3.5 + boxLines1.length * 3.5 + boxLines2.length * 3.4 + 2;
      } else if (isSimulado) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        boxLines1 = safeSplit(
          `RITMO ALVO DO SIMULADO: Pace ${details.targetPace}  |  Velocidade Alvo: ${details.targetSpeed} km/h (Distância: ${session.simuladoTargetDistanceKm || session.estimatedDistanceKm} km)`,
          innerBoxTextWidth
        );
        innerBoxHeight = 3.2 + boxLines1.length * 3.6 + 1.8;
      } else {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        boxLines1 = safeSplit(
          `Pace Recomendado: ${details.targetPace} (Faixa: ${details.paceRange})  |  Velocidade Média: ${details.targetSpeed} km/h (${details.speedRange})`,
          innerBoxTextWidth
        );
        innerBoxHeight = 3.2 + boxLines1.length * 3.6 + 1.8;
      }

      // Warmup / Cooldown / Average summary lines
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      const warmupText = details.isInterval
        ? `Aquecimento: ${details.warmupDurMin} min @ ${details.warmupSpeed} km/h (${details.warmupPace})  |  Desaquecimento: ${details.cooldownDurMin} min @ ${details.cooldownSpeed} km/h (${details.cooldownPace})  |  Média Global: ${details.avgSpeed} km/h (${details.avgPace})`
        : `Aquecimento: ${details.warmupDurMin} min @ ${details.warmupSpeed} km/h (${details.warmupPace})  |  Desaquecimento: ${details.cooldownDurMin} min @ ${details.cooldownSpeed} km/h (${details.cooldownPace})`;
      const warmupLines = safeSplit(warmupText, innerWidth);
      const warmupHeight = warmupLines.length * 3.3 + 1.2;

      // Guidance lines
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.6);
      const guidanceLines = safeSplit(
        `Orientação do Treinador: ${session.executionGuidance}`,
        innerWidth
      );
      const guidanceHeight = guidanceLines.length * 3.2;

      const cardHeight = 3.5 + headerBlockHeight + innerBoxHeight + 2 + warmupHeight + guidanceHeight + 2.5;

      checkPageBreak(cardHeight + 2.5);

      // Card Background
      if (isSimulado) {
        doc.setFillColor(255, 250, 245);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1.2, 1.2, 'F');
        doc.setDrawColor(255, 120, 40);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1.2, 1.2, 'S');
      } else {
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1, 1, 'F');
        doc.setDrawColor(220, 220, 220);
        doc.roundedRect(margin, y, contentWidth, cardHeight, 1, 1, 'S');
      }

      // Left Accent Strip
      if (isSimulado) {
        doc.setFillColor(255, 85, 0);
      } else if (details.isInterval) {
        doc.setFillColor(235, 70, 0);
      } else {
        doc.setFillColor(30, 110, 195);
      }
      doc.rect(margin, y, 2.5, cardHeight, 'F');

      // Header of Session: Day + Title (left) & Metadata (right)
      doc.setTextColor(20, 20, 20);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      safeText(titleLines, margin + 5, y + 4.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(isSimulado ? 230 : 255, isSimulado ? 60 : 85, 0);
      safeText(metaLines, pageWidth - margin - 4, y + 4.5, { align: 'right' });

      let curY = y + 3.5 + headerBlockHeight;

      if (details.isInterval) {
        doc.setFillColor(255, 245, 238);
        doc.roundedRect(margin + 5, curY, innerBoxWidth, innerBoxHeight, 1, 1, 'F');

        doc.setTextColor(190, 50, 0);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        safeText(boxLines1, margin + 7, curY + 4);

        doc.setTextColor(70, 70, 70);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        safeText(boxLines2, margin + 7, curY + 4 + boxLines1.length * 3.5 + 0.5);
      } else if (isSimulado) {
        doc.setFillColor(255, 238, 225);
        doc.roundedRect(margin + 5, curY, innerBoxWidth, innerBoxHeight, 1, 1, 'F');

        doc.setTextColor(200, 50, 0);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        safeText(boxLines1, margin + 7, curY + 4.2);
      } else {
        doc.setFillColor(242, 247, 252);
        doc.roundedRect(margin + 5, curY, innerBoxWidth, innerBoxHeight, 1, 1, 'F');

        doc.setTextColor(10, 60, 140);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.1);
        safeText(boxLines1, margin + 7, curY + 4.2);
      }

      curY += innerBoxHeight + 3;

      // Warmup & Cooldown
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.7);
      doc.setTextColor(80, 80, 80);
      safeText(warmupLines, margin + 5, curY);

      curY += warmupHeight;

      // Guidance text
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(6.6);
      doc.setTextColor(95, 95, 95);
      safeText(guidanceLines, margin + 5, curY);

      y += cardHeight + 2.5;
    });

    y += 3;
  });

  // Final Disclaimer Banner on the last page (wrapped with dynamic height)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  const disclaimerLines = safeSplit(
    'Respeite os ritmos prescritos e a recuperação programada. Em caso de dores agudas persistentes ou mal-estar, interrompa a sessão. Hidratação recomendada: 400-600 ml/hora.',
    contentWidth - 6
  );
  const disclaimerHeight = 7.5 + disclaimerLines.length * 3.4 + 2;

  checkPageBreak(disclaimerHeight + 2);
  doc.setFillColor(245, 245, 245);
  doc.roundedRect(margin, y, contentWidth, disclaimerHeight, 1, 1, 'F');
  doc.setDrawColor(255, 85, 0);
  doc.roundedRect(margin, y, contentWidth, disclaimerHeight, 1, 1, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(255, 85, 0);
  safeText('ORIENTAÇÃO DE SEGURANÇA E ADAPTAÇÃO:', margin + 3, y + 4.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(70, 70, 70);
  safeText(disclaimerLines, margin + 3, y + 8.3);

  drawPageFooter();

  return doc;
}

export function generateTrainingPlanPDF(
  profile: UserProfile,
  plan: TrainingPlan,
  latestTest?: VO2TestRecord | null,
  allTests: VO2TestRecord[] = []
) {
  const doc = buildTrainingPlanPDFDoc(profile, plan, latestTest, allTests);
  doc.save(`MinhaAssessoria_Planilha_${profile.name.replace(/\s+/g, '_')}.pdf`);
}

export async function shareTrainingPlanPDF(
  profile: UserProfile,
  plan: TrainingPlan,
  latestTest?: VO2TestRecord | null,
  allTests: VO2TestRecord[] = []
): Promise<{ status: 'shared' | 'downloaded' | 'cancelled' }> {
  const doc = buildTrainingPlanPDFDoc(profile, plan, latestTest, allTests);
  const fileName = `MinhaAssessoria_Planilha_${profile.name.replace(/\s+/g, '_')}.pdf`;
  const pdfBlob = doc.output('blob');
  const pdfFile = new File([pdfBlob], fileName, { type: 'application/pdf' });

  const shareData = {
    title: `Planilha de Treino — ${profile.name}`,
    text: `Planilha individualizada (${profile.targetDistance.toUpperCase()} • ${plan.totalWeeks} semanas) gerada pelo Minha Assessoria.`,
    files: [pdfFile],
  };

  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [pdfFile] })
    ) {
      await navigator.share(shareData);
      return { status: 'shared' };
    }
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      return { status: 'cancelled' };
    }
  }

  // Fallback: download the PDF file if native file sharing is unavailable
  doc.save(fileName);
  return { status: 'downloaded' };
}

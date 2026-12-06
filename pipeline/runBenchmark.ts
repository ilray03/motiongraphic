import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { synthesizeSpeechWithTimestamps, type WordTimestamp } from './transcriber';
import {
  generateValidatedSceneDsl,
  type SceneDsl,
  type TargetLanguage,
  type VideoFormat,
  type VisualLanguage,
} from './sceneDsl';
import { compileDslToDrawBody, getDslDimensions, renderDslToHtml } from './dslRenderer';
import { matchPromptTriggersToWords } from './sceneGenerator';
import { findLocalBrowserExecutable, renderSceneWithPlaywright, type RenderResult } from './renderer';
import { critiqueRenderedBlock, type CritiqueScores } from './critic';
import { updateComponentScores } from './libraryRegistry';
import { recordTopSolution } from './styleMemory';
import { inspectReferenceVideos } from './referenceComparator';
import { mixMasterAudio } from './audioMixer';
import { exportAllFlowPrompts, loadFlowMediaDataUris, resolveFlowInboxMedia } from './flowInbox';
import { evaluateQualityGates, type QualityGateResult } from './qualityGates';

interface BenchmarkCase {
  id: string;
  level: number;
  language?: TargetLanguage;
  format?: VideoFormat;
  visualLanguage?: VisualLanguage;
  category?: string;
  spoken: string;
  prompt: string;
}

interface CaseResult {
  id: string;
  level: number;
  language: TargetLanguage;
  format: VideoFormat;
  visualLanguage: VisualLanguage;
  prompt: string;
  attempts: number;
  finalScore: CritiqueScores;
  componentsUsed: string[];
  qualityGate: QualityGateResult;
  integratedLufs?: number;
  mp4Path?: string;
  renderMs: number;
}

const THRESHOLD = 85;
const MAX_ATTEMPTS = 5;

async function runBenchmark() {
  const args = process.argv.slice(2);
  const encodeMp4Flag = args.includes('--mp4');
  const forceLocal = args.includes('--local');
  const maxCasesArg = args.find((a) => a.startsWith('--limit='));
  const limit = maxCasesArg ? Number(maxCasesArg.split('=')[1]) : 20;

  const cases = (
    JSON.parse(fs.readFileSync(path.resolve('benchmark/cases.json'), 'utf8')) as BenchmarkCase[]
  ).slice(0, limit);

  const audioDir = path.resolve('benchmark/audio');
  const rendersDir = path.resolve('benchmark/renders');
  fs.mkdirSync(audioDir, { recursive: true });
  fs.mkdirSync(rendersDir, { recursive: true });

  console.log(`Running MotionForge benchmark on ${cases.length} cases (encodeMp4=${encodeMp4Flag})...`);

  const refs = inspectReferenceVideos();
  if (refs.length > 0) {
    console.log(`Found ${refs.length} reference video(s) in /reference.`);
  }

  const browser = await chromium.launch({
    executablePath: findLocalBrowserExecutable(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu-sandbox'],
  });

  const results: CaseResult[] = [];
  const allDsls: SceneDsl[] = [];
  let prevAnchor = undefined as SceneDsl['exitAnchor'] | undefined;

  try {
    for (let idx = 0; idx < cases.length; idx++) {
      const item = cases[idx];
      const lang: TargetLanguage = item.language || 'en';
      const fmt: VideoFormat = item.format || '16:9';
      const { width, height } = getDslDimensions(fmt);

      const wavPath = path.join(audioDir, `${item.id}.wav`);
      const tsPath = path.join(audioDir, `${item.id}.timestamps.json`);

      let transcription: { durationMs: number; words: WordTimestamp[] };
      if (fs.existsSync(wavPath) && fs.existsSync(tsPath)) {
        const cached = JSON.parse(fs.readFileSync(tsPath, 'utf8')) as {
          text?: string;
          durationMs: number;
          words: WordTimestamp[];
        };
        if (cached.text === item.spoken && cached.words.length > 0) {
          transcription = cached;
        } else {
          transcription = synthesizeSpeechWithTimestamps(item.spoken, wavPath, tsPath);
        }
      } else {
        transcription = synthesizeSpeechWithTimestamps(item.spoken, wavPath, tsPath);
      }

      const caseOutDir = path.join(rendersDir, item.id);
      const flowMatch = resolveFlowInboxMedia(item.id, transcription.durationMs, caseOutDir);
      const flowFrames = flowMatch
        ? loadFlowMediaDataUris(flowMatch.preparedPath, flowMatch.framePaths)
        : [];

      let hints: string[] = [];
      let bestScore: CritiqueScores | null = null;
      let bestDsl: SceneDsl | null = null;
      let bestHtml = '';
      let bestRender: RenderResult | null = null;
      let bestMp4: string | undefined;
      let totalRenderMs = 0;
      let attempts = 0;

      const shouldEncodeMp4 =
        encodeMp4Flag || ['mf01', 'mf04', 'mf13', 'mf19', 'mf20'].includes(item.id);

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        attempts = attempt;
        const { dsl } = await generateValidatedSceneDsl({
          blockId: item.id,
          order: idx,
          spokenText: item.spoken,
          prompt: hints.length ? `${item.prompt} (${hints.join('; ')})` : item.prompt,
          durationMs: transcription.durationMs,
          words: transcription.words,
          language: lang,
          format: fmt,
          visualLanguage: item.visualLanguage,
          prevExitAnchor: prevAnchor,
          flowMediaPath: flowMatch?.preparedPath,
          forceLocal: forceLocal || attempt >= 2,
        });

        const html = renderDslToHtml(dsl, transcription.words, flowFrames);
        const drawBody = compileDslToDrawBody(dsl, transcription.words, flowFrames);
        const componentsUsed = [...new Set(dsl.layers.map((l) => l.component))];
        const triggers = matchPromptTriggersToWords(
          item.prompt,
          transcription.words,
          transcription.durationMs,
        );

        const render = await renderSceneWithPlaywright({
          html,
          outDir: caseOutDir,
          durationMs: transcription.durationMs,
          width,
          height,
          encodeMp4: false,
          keyframeTimesMs: [
            Math.round(transcription.durationMs * 0.12),
            Math.round(transcription.durationMs * 0.48),
            Math.round(transcription.durationMs * 0.86),
          ],
          sharedBrowser: browser,
        });

        totalRenderMs += render.renderMs;
        if (render.runtimeError) {
          hints = [...hints, `Runtime error: ${render.runtimeError}`];
          continue;
        }

        const critique = await critiqueRenderedBlock({
          prompt: item.prompt,
          scene: {
            html,
            drawBody,
            componentsUsed,
            triggerTimestamps: triggers,
            generator: 'local-procedural',
          },
          render,
          words: transcription.words,
        });

        if (!bestScore || critique.average >= bestScore.average) {
          bestScore = critique;
          bestDsl = dsl;
          bestHtml = html;
          bestRender = render;
        }

        if (critique.average >= THRESHOLD) {
          break;
        }
        hints = [...hints, ...critique.fixes];
      }

      if (bestDsl) {
        allDsls.push(bestDsl);
        prevAnchor = bestDsl.exitAnchor;
      }

      let loudnessMetrics = undefined;
      if (shouldEncodeMp4 && bestHtml && bestDsl) {
        const mixed = mixMasterAudio({
          voiceWavPath: wavPath,
          sfxCues: bestDsl.sfxCues,
          durationMs: transcription.durationMs,
          outPath: path.join(caseOutDir, 'master_audio.wav'),
          workDir: path.join(caseOutDir, 'audio_work'),
        });
        loudnessMetrics = mixed.metrics;

        const finalRender = await renderSceneWithPlaywright({
          html: bestHtml,
          outDir: caseOutDir,
          durationMs: transcription.durationMs,
          width,
          height,
          audioWavPath: mixed.masterWavPath,
          encodeMp4: true,
          sharedBrowser: browser,
        });
        bestMp4 = finalRender.mp4Path;
        bestRender = finalRender;
        totalRenderMs += finalRender.renderMs;
      }

      if (bestScore && bestDsl && bestRender) {
        const componentsUsed = [...new Set(bestDsl.layers.map((l) => l.component))];
        const qg = evaluateQualityGates({
          dsls: [bestDsl],
          renders: [bestRender],
          wordsByBlock: [transcription.words],
          mp4Path: bestMp4,
          loudness: loudnessMetrics,
        });

        updateComponentScores(componentsUsed, bestScore.average);
        if (bestScore.average >= 88) {
          recordTopSolution({
            prompt: item.prompt,
            score: bestScore.average,
            componentsUsed,
            summary: `DSL verified in ${attempts} attempt(s) (${bestScore.evaluator})`,
            recordedAt: new Date().toISOString(),
          });
        }

        results.push({
          id: item.id,
          level: item.level,
          language: lang,
          format: fmt,
          visualLanguage: bestDsl.visualLanguage,
          prompt: item.prompt,
          attempts,
          finalScore: bestScore,
          componentsUsed,
          qualityGate: qg,
          integratedLufs: loudnessMetrics?.integratedLufs,
          mp4Path: bestMp4,
          renderMs: totalRenderMs,
        });

        console.log(
          `[${item.id} L${item.level} ${lang} ${fmt}] score=${bestScore.average} (${bestScore.evaluator}) gates=${qg.passed ? 'PASS' : 'FAIL'} rhm=${qg.eventsPerSecond}/s offset=${qg.wordHitOffsetMaxFrames}f${loudnessMetrics ? ` lufs=${loudnessMetrics.integratedLufs}` : ''} attempts=${attempts}`,
        );
      }
    }
  } finally {
    await browser.close();
  }

  exportAllFlowPrompts(allDsls, path.resolve('benchmark/flow_prompts.txt'));

  // Aggregate per-level stats
  const byLevel = new Map<number, CaseResult[]>();
  for (const r of results) {
    const arr = byLevel.get(r.level) || [];
    arr.push(r);
    byLevel.set(r.level, arr);
  }

  const levelSummary = [1, 2, 3, 4, 5].map((lvl) => {
    const arr = byLevel.get(lvl) || [];
    const avg = arr.length
      ? Math.round(arr.reduce((a, b) => a + b.finalScore.average, 0) / arr.length)
      : 0;
    const gatesPassed = arr.filter((x) => x.qualityGate.passed).length;
    return { level: lvl, count: arr.length, avg, gatesPassed, passed: avg > THRESHOLD && gatesPassed === arr.length };
  });

  const worst = [...results].sort((a, b) => a.finalScore.average - b.finalScore.average)[0];
  const overallAvg = Math.round(
    results.reduce((a, b) => a + b.finalScore.average, 0) / Math.max(1, results.length),
  );
  const allGatesPassed = results.filter((r) => r.qualityGate.passed).length;

  const levelNames: Record<number, string> = {
    1: 'End-to-end DSL pipeline (EN/FR/AR, 16:9 & 9:16)',
    2: 'DSL + core components + word-synced kinetic subtitles',
    3: 'Anchored transitions, moving camera, motion blur, sound design',
    4: 'Full component library, 2.5D parallax, mascot emotions, Arabic RTL, Flow',
    5: 'Broadcast quality: all quality gates pass across 20 cases',
  };

  const levelRows = levelSummary
    .map(
      (s) =>
        `| ${s.level} | ${levelNames[s.level]} | > ${THRESHOLD} + Gates | ${
          s.passed ? 'Validé' : 'En cours'
        } | ${s.avg}/100 (${s.gatesPassed}/${s.count} gates) |`,
    )
    .join('\n');

  const caseRows = results
    .map(
      (r) =>
        `| ${r.id} | L${r.level} | ${r.language} | ${r.format} | ${r.visualLanguage} | ${r.finalScore.average} | ${r.qualityGate.passed ? 'PASS' : 'FAIL'} | ${r.qualityGate.eventsPerSecond}/s | ${r.integratedLufs ?? '-'} | ${r.attempts} | ${r.componentsUsed.join(', ')} |`,
    )
    .join('\n');

  const refSection =
    refs.length > 0
      ? `\n## Comparaison /reference\n` +
        refs
          .map(
            (r) =>
              `- **${r.referenceFile}** : ${r.keyframeCount} images clés extraites, cadence moyenne = ${r.averageEventCadenceS}s`,
          )
          .join('\n')
      : `\n## Comparaison /reference\n- Aucune vidéo déposée dans \`/reference\` (calibration sur \`STYLE_BIBLE.md\`).`;

  const scorecard = `# SCORECARD.md — MotionForge Benchmark (${results.length} cases)

Dernière exécution : ${new Date().toISOString()} · Score global moyen : **${overallAvg}/100** · Quality Gates : **${allGatesPassed}/${results.length} PASS**

## Objectif par niveau
| Niveau | Description | Seuil requis | Statut | Score moyen |
| --- | --- | --- | --- | --- |
${levelRows}

## Résultats détaillés (${results.length} cas)
| ID | Niv | Lang | Format | Style | Moy | Gates | Rythme | LUFS | Essais | Composants DSL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${caseRows}
${refSection}
`;
  fs.writeFileSync(path.resolve('SCORECARD.md'), scorecard);

  fs.writeFileSync(
    path.resolve('benchmark/latest_results.json'),
    JSON.stringify({ timestamp: new Date().toISOString(), overallAvg, allGatesPassed, levelSummary, results }, null, 2),
  );

  console.log(`\nMotionForge Benchmark complete! Average=${overallAvg}/100 · Quality Gates=${allGatesPassed}/${results.length}`);
  if (worst) console.log(`Lowest score: ${worst.id} (${worst.finalScore.average}/100)`);
}

runBenchmark().catch((err) => {
  console.error(err);
  process.exit(1);
});

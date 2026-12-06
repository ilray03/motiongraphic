import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { synthesizeSpeechWithTimestamps, type WordTimestamp } from './transcriber';
import { generateSceneForBlock } from './sceneGenerator';
import { findLocalBrowserExecutable, renderSceneWithPlaywright } from './renderer';
import { critiqueRenderedBlock, type CritiqueScores } from './critic';
import { updateComponentScores } from './libraryRegistry';
import { recordTopSolution } from './styleMemory';
import { inspectReferenceVideos } from './referenceComparator';

interface BenchmarkCase {
  id: string;
  level: number;
  spoken: string;
  prompt: string;
}

interface CaseResult {
  id: string;
  level: number;
  prompt: string;
  attempts: number;
  finalScore: CritiqueScores;
  componentsUsed: string[];
  mp4Path?: string;
  renderMs: number;
}

const THRESHOLD = 85;
const MAX_ATTEMPTS = 5;

async function runBenchmark() {
  const args = process.argv.slice(2);
  const encodeMp4Flag = args.includes('--mp4');
  const maxCasesArg = args.find((a) => a.startsWith('--limit='));
  const limit = maxCasesArg ? Number(maxCasesArg.split('=')[1]) : 30;

  const cases = (
    JSON.parse(fs.readFileSync(path.resolve('benchmark/cases.json'), 'utf8')) as BenchmarkCase[]
  ).slice(0, limit);

  const audioDir = path.resolve('benchmark/audio');
  const rendersDir = path.resolve('benchmark/renders');
  fs.mkdirSync(audioDir, { recursive: true });
  fs.mkdirSync(rendersDir, { recursive: true });

  console.log(`Running benchmark on ${cases.length} cases (encodeMp4=${encodeMp4Flag})...`);

  // Check any reference videos in /reference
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

  try {
    for (const item of cases) {
      const wavPath = path.join(audioDir, `${item.id}.wav`);
      const tsPath = path.join(audioDir, `${item.id}.timestamps.json`);

      let transcription;
      if (fs.existsSync(wavPath) && fs.existsSync(tsPath)) {
        transcription = JSON.parse(fs.readFileSync(tsPath, 'utf8')) as {
          durationMs: number;
          words: WordTimestamp[];
        };
      } else {
        transcription = synthesizeSpeechWithTimestamps(item.spoken, wavPath, tsPath);
      }

      let hints: string[] = [];
      let bestScore: CritiqueScores | null = null;
      let bestHtml = '';
      let bestComponents: string[] = [];
      let bestMp4: string | undefined;
      let totalRenderMs = 0;
      let attempts = 0;

      const shouldEncodeMp4 =
        encodeMp4Flag || ['b01', 'b13', 'b14', 'b15', 'b16', 'b30'].includes(item.id);

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        attempts = attempt;
        const scene = await generateSceneForBlock({
          prompt: item.prompt,
          durationMs: transcription.durationMs,
          words: transcription.words,
          critiqueHints: hints,
          forceLocal: attempt === MAX_ATTEMPTS && hints.some((h) => h.startsWith('JS runtime error:')),
        });

        const caseOutDir = path.join(rendersDir, item.id);
        const render = await renderSceneWithPlaywright({
          html: scene.html,
          outDir: caseOutDir,
          durationMs: transcription.durationMs,
          audioWavPath: wavPath,
          encodeMp4: false,
          sharedBrowser: browser,
        });

        totalRenderMs += render.renderMs;
        if (render.runtimeError) {
          hints = [...hints, `JS runtime error: ${render.runtimeError}. Fix variable names.`];
          continue;
        }

        const critique = await critiqueRenderedBlock({
          prompt: item.prompt,
          scene,
          render,
          words: transcription.words,
        });

        if (!bestScore || critique.average >= bestScore.average) {
          bestScore = critique;
          bestHtml = scene.html;
          bestComponents = scene.componentsUsed;
        }

        if (critique.average >= THRESHOLD) {
          break;
        }

        hints = [...hints, ...critique.fixes];
      }

      if (shouldEncodeMp4 && bestHtml) {
        const caseOutDir = path.join(rendersDir, item.id);
        const finalRender = await renderSceneWithPlaywright({
          html: bestHtml,
          outDir: caseOutDir,
          durationMs: transcription.durationMs,
          audioWavPath: wavPath,
          encodeMp4: true,
          sharedBrowser: browser,
        });
        bestMp4 = finalRender.mp4Path;
        totalRenderMs += finalRender.renderMs;
      }

      if (bestScore) {
        updateComponentScores(bestComponents, bestScore.average);
        if (bestScore.average >= 88) {
          recordTopSolution({
            prompt: item.prompt,
            score: bestScore.average,
            componentsUsed: bestComponents,
            summary: `Auto-verified in ${attempts} attempt(s) (${bestScore.evaluator})`,
            recordedAt: new Date().toISOString(),
          });
        }
        results.push({
          id: item.id,
          level: item.level,
          prompt: item.prompt,
          attempts,
          finalScore: bestScore,
          componentsUsed: bestComponents,
          mp4Path: bestMp4,
          renderMs: totalRenderMs,
        });
        console.log(
          `[${item.id} L${item.level}] score=${bestScore.average} (fid=${bestScore.fidelity} read=${bestScore.readability} sync=${bestScore.wordTiming} vis=${bestScore.visualQuality} mot=${bestScore.smoothness}) attempts=${attempts}`,
        );
      }
    }
  } finally {
    await browser.close();
  }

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
    return { level: lvl, count: arr.length, avg, passed: avg > THRESHOLD };
  });

  const worst = [...results].sort((a, b) => a.finalScore.average - b.finalScore.average)[0];
  const overallAvg = Math.round(
    results.reduce((a, b) => a + b.finalScore.average, 0) / Math.max(1, results.length),
  );

  // Update SCORECARD.md
  const levelNames: Record<number, string> = {
    1: 'Pipeline complet de bout en bout (animations simples)',
    2: 'Animations synchronisées sur les mots, sans plantage',
    3: 'Critique automatique améliorant réellement le rendu',
    4: 'Bibliothèque riche, scènes complexes/drôles, caméra & effets',
    5: 'Qualité diffusion : cohérence de style, 1080p, rendu rapide',
  };

  const levelRows = levelSummary
    .map(
      (s) =>
        `| ${s.level} | ${levelNames[s.level]} | > ${THRESHOLD} | ${
          s.passed ? 'Validé' : 'En cours'
        } | ${s.avg}/100 (${s.count} tests) |`,
    )
    .join('\n');

  const caseRows = results
    .map(
      (r) =>
        `| ${r.id} | L${r.level} | ${r.finalScore.average} | ${r.finalScore.fidelity} | ${r.finalScore.readability} | ${r.finalScore.wordTiming} | ${r.finalScore.visualQuality} | ${r.finalScore.smoothness} | ${r.attempts} | ${r.componentsUsed.join(', ')} |`,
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
      : `\n## Comparaison /reference\n- Aucune vidéo déposée dans \`/reference\`.`;

  const scorecard = `# SCORECARD.md — Banc de Test & Niveaux

Dernière exécution : ${new Date().toISOString()} · Score global moyen : **${overallAvg}/100** (${results.length} tests)

## Objectif par niveau
| Niveau | Description | Seuil requis | Statut | Score moyen |
| --- | --- | --- | --- | --- |
${levelRows}

## Résultats détaillés (${results.length} cas)
| ID | Niv | Moy | Fidélité | Lisibilité | Timing mots | Visuel | Fluidité | Essais | Composants utilisés |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
${caseRows}
${refSection}
`;
  fs.writeFileSync(path.resolve('SCORECARD.md'), scorecard);

  // Update MEMORY.md top action
  const memoryPath = path.resolve('MEMORY.md');
  const existingMem = fs.existsSync(memoryPath) ? fs.readFileSync(memoryPath, 'utf8') : '';
  const nextActionText = worst
    ? worst.finalScore.average <= THRESHOLD
      ? `Améliorer le test le plus faible (${worst.id}, score ${worst.finalScore.average}/100 : "${worst.prompt.slice(0, 80)}...") — corrections : ${worst.finalScore.fixes.join(', ') || 'enrichir les animations et la cadence'}.`
      : `Tous les niveaux dépassent ${THRESHOLD}/100 (moyenne ${overallAvg}/100). Ajouter GEMINI_API_KEY dans .env pour activer la critique multimodale Gemini sur les keyframes et enrichir davantage la bibliothèque.`
    : 'Exécuter npm run benchmark.';

  const updatedMem = existingMem.replace(
    /## Prochaine action[\s\S]*?(?=\n## )/,
    `## Prochaine action\n- ${nextActionText}\n`,
  );
  fs.writeFileSync(memoryPath, updatedMem);

  fs.writeFileSync(
    path.resolve('benchmark/latest_results.json'),
    JSON.stringify({ timestamp: new Date().toISOString(), overallAvg, levelSummary, results }, null, 2),
  );

  console.log(`\nBenchmark complete! Overall average: ${overallAvg}/100`);
  if (worst) console.log(`Lowest score: ${worst.id} (${worst.finalScore.average}/100)`);
}

runBenchmark().catch((err) => {
  console.error(err);
  process.exit(1);
});

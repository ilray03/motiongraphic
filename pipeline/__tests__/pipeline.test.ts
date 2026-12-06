import { describe, expect, it } from 'vitest';
import { alignAndSplitIntoBlocks } from '../aligner';
import { searchLibraryComponents } from '../libraryRegistry';
import { matchPromptTriggersToWords } from '../sceneGenerator';

describe('local motion pipeline modules', () => {
  it('aligner removes fillers and duplicate false starts', () => {
    const words = [
      { word: 'euh', startMs: 0, endMs: 200 },
      { word: 'Je', startMs: 250, endMs: 400 },
      { word: 'veux', startMs: 410, endMs: 600 },
      { word: 'Je', startMs: 700, endMs: 850 },
      { word: 'veux', startMs: 860, endMs: 1000 },
      { word: 'montrer', startMs: 1050, endMs: 1400 },
      { word: 'ceci.', startMs: 1420, endMs: 1800 },
    ];
    const { blocks, dropped } = alignAndSplitIntoBlocks(words);
    expect(dropped.length).toBeGreaterThanOrEqual(2);
    expect(blocks).toHaveLength(1);
    expect(blocks[0].spokenText).toBe('Je veux montrer ceci.');
  });

  it('library search finds relevant components before generation', () => {
    const matches = searchLibraryComponents(
      'Un chat sur une licorne géante tire à la mitrailleuse sur la montagne',
      4,
    );
    const ids = matches.map((m) => m.id);
    expect(ids).toContain('unicorn-cat-laser');
    expect(ids).toContain('mountain-destructible');
  });

  it('maps quoted triggers in prompts to exact spoken word timestamps', () => {
    const words = [
      { word: 'The', startMs: 0, endMs: 200 },
      { word: 'results', startMs: 210, endMs: 500 },
      { word: 'look', startMs: 510, endMs: 750 },
      { word: 'absolutely', startMs: 800, endMs: 1300 },
      { word: 'perfect.', startMs: 1350, endMs: 1900 },
    ];
    const triggers = matchPromptTriggersToWords(
      "Sur 'absolutely' le mot s'écrase ; sur 'perfect' il détruit.",
      words,
      2000,
    );
    expect(triggers).toEqual([
      { word: 'absolutely', ms: 800 },
      { word: 'perfect', ms: 1350 },
    ]);
  });
});

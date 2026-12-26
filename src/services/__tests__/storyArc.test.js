import AsyncStorage from '@react-native-async-storage/async-storage';
import { storyArcMethods } from '../storyGeneration/storyArc';
import { ABSOLUTE_FACTS, REVEAL_TIMING, STORY_STRUCTURE } from '../../data/storyBible';

function createHost(personalityImpl) {
  const host = {
    storyArc: null,
    chapterOutlines: new Map(),
    _analyzePathPersonality: jest.fn(
      personalityImpl || (() => ({ riskTolerance: 'balanced', scores: { aggressive: 50, methodical: 50 } })),
    ),
    _getPathKeyForChapter: jest.fn((chapter, choiceHistory = []) =>
      choiceHistory.length ? `PATH_${chapter}_${choiceHistory.length}` : 'ROOT',
    ),
  };

  Object.entries(storyArcMethods).forEach(([key, fn]) => {
    host[key] = fn.bind(host);
  });

  return host;
}

describe('storyArcMethods', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
  });

  describe('_createStoryArc — all 12 chapters, phases, beat types, and canon anchors', () => {
    test('builds coherent 12-chapter arc matching STORY_STRUCTURE phases and beat types', () => {
      const host = createHost(() => ({ riskTolerance: 'balanced', scores: { aggressive: 50, methodical: 50 } }));
      const arc = host._createStoryArc('BALANCED', []);

      expect(arc.key).toBe('arc_BALANCED');
      expect(arc.superPathKey).toBe('BALANCED');
      expect(arc.playerPersonality).toBe('balanced');
      expect(arc.overallTheme).toBe('Redemption through confronting past mistakes');
      expect(arc.chapterArcs).toHaveLength(12);

      const expectedPhases = {
        1: 'INCITING INCIDENT',
        2: STORY_STRUCTURE.pacing.chapters2to4.phase,
        3: STORY_STRUCTURE.pacing.chapters2to4.phase,
        4: STORY_STRUCTURE.pacing.chapters2to4.phase,
        5: STORY_STRUCTURE.pacing.chapters5to7.phase,
        6: STORY_STRUCTURE.pacing.chapters5to7.phase,
        7: STORY_STRUCTURE.pacing.chapters5to7.phase,
        8: STORY_STRUCTURE.pacing.chapters8to10.phase,
        9: STORY_STRUCTURE.pacing.chapters8to10.phase,
        10: STORY_STRUCTURE.pacing.chapters8to10.phase,
        11: STORY_STRUCTURE.pacing.chapters11to12.phase,
        12: STORY_STRUCTURE.pacing.chapters11to12.phase,
      };

      arc.chapterArcs.forEach((chapterArc, idx) => {
        const chapter = idx + 1;
        expect(chapterArc.chapter).toBe(chapter);
        expect(chapterArc.phase).toBe(expectedPhases[chapter]);
        expect(chapterArc.beatType).toBe(STORY_STRUCTURE.chapterBeatTypes[chapter].type);
        expect(chapterArc.tensionLevel).toBeGreaterThanOrEqual(1);
        expect(chapterArc.tensionLevel).toBeLessThanOrEqual(10);
        expect(chapterArc.primaryFocus).toBeTruthy();
        expect(chapterArc.endingHook).toBeTruthy();
        expect(chapterArc.personalStakes).toContain(ABSOLUTE_FACTS.protagonist.fullName);
        expect(chapterArc.emotionalAnchor).toBeTruthy();
      });

      // Chapter 12 explicitly resolves Margot Perrin without a Chapter 13 cliffhanger
      expect(arc.chapterArcs[11].primaryFocus).toContain('Margot Perrin');
      expect(arc.characterArcs.protagonist).toContain('Under-Map');
      expect(arc.characterArcs.antagonist).toContain(ABSOLUTE_FACTS.protagonist.fullName);
      expect(arc.consistencyAnchors.join(' ')).toContain(ABSOLUTE_FACTS.protagonist.fullName);
      expect(arc.consistencyAnchors.join(' ')).toContain(ABSOLUTE_FACTS.antagonist.trueName);
      expect(arc.consistencyAnchors.join(' ')).toContain(REVEAL_TIMING.underMap.firstUndeniable.label);
    });

    test('sets aggressive and methodical overall themes according to riskTolerance', () => {
      const aggressiveHost = createHost(() => ({ riskTolerance: 'high', scores: { aggressive: 80, methodical: 20 } }));
      const aggressiveArc = aggressiveHost._createStoryArc('AGGRESSIVE', [{ choice: 'A' }]);
      expect(aggressiveArc.playerPersonality).toBe('high');
      expect(aggressiveArc.overallTheme).toContain('decisive action and confrontation');

      const methodicalHost = createHost(() => ({ riskTolerance: 'low', scores: { aggressive: 20, methodical: 80 } }));
      const methodicalArc = methodicalHost._createStoryArc('METHODICAL', [{ choice: 'B' }]);
      expect(methodicalArc.playerPersonality).toBe('low');
      expect(methodicalArc.overallTheme).toContain('patient investigation and truth-seeking');

      const fallbackHost = createHost(() => ({}));
      const fallbackArc = fallbackHost._createStoryArc('BALANCED', []);
      expect(fallbackArc.playerPersonality).toBe('balanced');
    });
  });

  describe('_getSuperPathKey', () => {
    test('maps riskTolerance values to AGGRESSIVE, METHODICAL, and BALANCED', () => {
      expect(createHost(() => ({ riskTolerance: 'high' }))._getSuperPathKey([])).toBe('AGGRESSIVE');
      expect(createHost(() => ({ riskTolerance: 'low' }))._getSuperPathKey([])).toBe('METHODICAL');
      expect(createHost(() => ({ riskTolerance: 'balanced' }))._getSuperPathKey([])).toBe('BALANCED');
      expect(createHost(() => null)._getSuperPathKey([])).toBe('BALANCED');
    });
  });

  describe('personality drift detection and arc adaptation', () => {
    test('_detectPersonalityDrift enforces 2-decision threshold, category changes, and >25 magnitude boundary', () => {
      const host = createHost();

      // Missing snapshot never adapts
      expect(host._detectPersonalityDrift({}, { riskTolerance: 'high' }, [{}, {}])).toEqual({
        shouldAdapt: false,
        magnitude: 0,
      });

      const baseArc = {
        personalitySnapshot: {
          riskTolerance: 'balanced',
          scores: { aggressive: 50, methodical: 50 },
          choiceCount: 1,
        },
      };

      // Only 1 new decision: blocked even if category changed
      const oneDecision = host._detectPersonalityDrift(
        baseArc,
        { riskTolerance: 'high', scores: { aggressive: 90, methodical: 10 } },
        [{}, {}],
      );
      expect(oneDecision.newDecisions).toBe(1);
      expect(oneDecision.shouldAdapt).toBe(false);

      // 2 new decisions + category change -> adapts
      const catChange = host._detectPersonalityDrift(
        baseArc,
        { riskTolerance: 'high', scores: { aggressive: 60, methodical: 45 } },
        [{}, {}, {}],
      );
      expect(catChange.shouldAdapt).toBe(true);
      expect(catChange.categoryChanged).toBe(true);
      expect(catChange.from).toBe('balanced');
      expect(catChange.to).toBe('high');

      // 2 new decisions, same category, magnitude exactly 25 -> does NOT adapt (> 25 required)
      const boundary25 = host._detectPersonalityDrift(
        baseArc,
        { riskTolerance: 'balanced', scores: { aggressive: 65, methodical: 40 } }, // (15 - (-10)) = 25
        [{}, {}, {}],
      );
      expect(boundary25.magnitude).toBe(25);
      expect(boundary25.shouldAdapt).toBe(false);

      // 2 new decisions, same category, magnitude 26 -> adapts
      const magnitude26 = host._detectPersonalityDrift(
        baseArc,
        { riskTolerance: 'balanced', scores: { aggressive: 66, methodical: 40 } }, // (16 - (-10)) = 26
        [{}, {}, {}],
      );
      expect(magnitude26.magnitude).toBe(26);
      expect(magnitude26.shouldAdapt).toBe(true);
    });

    test('_adaptThemeForPersonality handles all path transitions cleanly', () => {
      const host = createHost();

      expect(
        host._adaptThemeForPersonality('Redemption through patient investigation and truth-seeking', 'METHODICAL', 'AGGRESSIVE'),
      ).toContain('decisive action and hard truths');
      expect(
        host._adaptThemeForPersonality('A quiet mystery', 'BALANCED', 'AGGRESSIVE'),
      ).toBe('A quiet mystery, now driven by urgency and confrontation');

      expect(
        host._adaptThemeForPersonality('Redemption through decisive action and confrontation', 'AGGRESSIVE', 'METHODICAL'),
      ).toContain('methodical truth-seeking');
      expect(
        host._adaptThemeForPersonality('A quiet mystery', 'BALANCED', 'METHODICAL'),
      ).toBe('A quiet mystery, tempered by careful investigation');

      expect(
        host._adaptThemeForPersonality('Base theme', 'AGGRESSIVE', 'BALANCED'),
      ).toBe('Base theme, adapting approach as circumstances demand');

      // Same path returns unchanged
      expect(host._adaptThemeForPersonality('Same theme', 'AGGRESSIVE', 'AGGRESSIVE')).toBe('Same theme');
      expect(host._adaptThemeForPersonality('Same theme', 'METHODICAL', 'METHODICAL')).toBe('Same theme');
    });

    test('_adaptChapterArcForPersonality clamps tensionLevel to [1, 10] and rewrites decision themes', () => {
      const host = createHost();

      const highClamped = host._adaptChapterArcForPersonality(
        { chapter: 11, tensionLevel: 10, decisionTheme: 'Wait and gather evidence' },
        { riskTolerance: 'high' },
      );
      expect(highClamped.tensionLevel).toBe(10);
      expect(highClamped.decisionTheme).toBe('act decisively and act decisively evidence');
      expect(highClamped.personalityAdapted).toBe(true);
      expect(highClamped.adaptedForPath).toBe('high');

      const lowClamped = host._adaptChapterArcForPersonality(
        { chapter: 2, tensionLevel: 1, decisionTheme: 'Confront and force the issue' },
        { riskTolerance: 'low' },
      );
      expect(lowClamped.tensionLevel).toBe(1);
      expect(lowClamped.decisionTheme).toBe('investigate thoroughly and investigate thoroughly the issue');
      expect(lowClamped.adaptedForPath).toBe('low');

      const balancedDefault = host._adaptChapterArcForPersonality(
        { chapter: 5 },
        { riskTolerance: 'balanced' },
      );
      expect(balancedDefault.personalityAdapted).toBe(true);
      expect(balancedDefault.adaptedForPath).toBe('balanced');
    });

    test('_adaptJackArcForPersonality covers early, mid-story, late, and final chapter boundaries', () => {
      const host = createHost();

      expect(host._adaptJackArcForPersonality('Base', { riskTolerance: 'high' }, 4)).toContain('early chapters');
      expect(host._adaptJackArcForPersonality('Base', { riskTolerance: 'low' }, 7)).toContain('mid-story chapters');
      expect(host._adaptJackArcForPersonality('Base', { riskTolerance: 'balanced' }, 10)).toContain('late chapters');
      expect(host._adaptJackArcForPersonality('', { riskTolerance: 'high' }, 11)).toContain('final chapters');
      expect(host._adaptJackArcForPersonality(null, { riskTolerance: 'low' }, 12)).toContain(
        'From skeptical records clerk to Under-Map-literate investigator',
      );
    });

    test('_adaptStoryArcForDrift preserves played chapters and adapts only current/future chapters', async () => {
      const host = createHost(() => ({ riskTolerance: 'high', scores: { aggressive: 85, methodical: 15 } }));
      const original = host._createStoryArc('METHODICAL', []);
      original.characterArcs = { jack: 'Legacy protagonist arc' };

      const adapted = await host._adaptStoryArcForDrift(
        original,
        { riskTolerance: 'high', scores: { aggressive: 85, methodical: 15 } },
        5,
        [{}, {}, {}],
      );

      expect(adapted.key).toBe('arc_AGGRESSIVE');
      expect(adapted.previousSuperPathKey).toBe('METHODICAL');
      expect(adapted.adaptedFromChapter).toBe(5);
      expect(adapted.personalitySnapshot.choiceCount).toBe(3);

      // Chapters 1-4 untouched; chapters 5-12 adapted
      adapted.chapterArcs.forEach((ch) => {
        if (ch.chapter < 5) {
          expect(ch.personalityAdapted).toBeUndefined();
        } else {
          expect(ch.personalityAdapted).toBe(true);
          expect(ch.adaptedForPath).toBe('high');
        }
      });

      expect(adapted.characterArcs.protagonist).toContain('Legacy protagonist arc');
      expect(adapted.characterArcs.protagonist).toContain('mid-story chapters');
    });
  });

  describe('ensureStoryArc persistence & lifecycle', () => {
    test('creates, caches, persists, reloads from storage, and adapts on drift', async () => {
      let personality = { riskTolerance: 'low', scores: { aggressive: 20, methodical: 80 } };
      const host = createHost(() => personality);

      // Cold start creates & saves arc
      const created = await host.ensureStoryArc([]);
      expect(created.key).toBe('arc_METHODICAL');
      expect(created.personalitySnapshot.choiceCount).toBe(0);
      const rawSaved = await AsyncStorage.getItem('story_arc_arc_METHODICAL');
      expect(rawSaved).toBeTruthy();

      // Warm cache returns exact instance
      const cached = await host.ensureStoryArc([]);
      expect(cached).toBe(created);

      // Clear memory -> reloads from AsyncStorage
      host.storyArc = null;
      const reloaded = await host.ensureStoryArc([]);
      expect(reloaded.key).toBe('arc_METHODICAL');
      expect(reloaded.chapterArcs).toHaveLength(12);

      // Personality shifts significantly after 2 choices -> in-memory adaptation
      personality = { riskTolerance: 'high', scores: { aggressive: 85, methodical: 15 } };
      const adapted = await host.ensureStoryArc([{ a: 1 }, { a: 2 }]);
      expect(adapted.key).toBe('arc_AGGRESSIVE');
      expect(adapted.previousSuperPathKey).toBe('METHODICAL');
      expect(adapted.adaptedFromChapter).toBe(3);

      // Saved-arc drift path: load existing arc from storage and detect drift immediately
      await AsyncStorage.setItem('story_arc_arc_AGGRESSIVE', JSON.stringify({
        ...created,
        key: 'arc_AGGRESSIVE',
        superPathKey: 'METHODICAL',
        personalitySnapshot: { riskTolerance: 'low', scores: { aggressive: 10, methodical: 90 }, choiceCount: 0 },
      }));
      host.storyArc = null;
      const savedDrift = await host.ensureStoryArc([{ a: 1 }, { a: 2 }, { a: 3 }]);
      expect(savedDrift.adaptedFromChapter).toBe(4);
      expect(savedDrift.superPathKey).toBe('AGGRESSIVE');
    });

    test('_loadStoryArc and _saveStoryArc recover safely from storage/JSON errors', async () => {
      const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
      const host = createHost();

      await AsyncStorage.setItem('story_arc_corrupt', '{not-valid-json');
      await expect(host._loadStoryArc('corrupt')).resolves.toBeNull();

      const setItemSpy = jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
      await expect(host._saveStoryArc('k', { ok: true })).resolves.toBeUndefined();

      setItemSpy.mockRestore();
      warnSpy.mockRestore();
    });
  });

  describe('_createChapterOutline & ensureChapterOutline', () => {
    test('produces valid chapter outlines for chapters 1..12 and boundary inputs (0, 13)', () => {
      const host = createHost();

      for (let ch = 1; ch <= 12; ch += 1) {
        const outline = host._createChapterOutline(ch, 'PATH_A');
        expect(outline.chapter).toBe(ch);
        expect(outline.pathKey).toBe('PATH_A');
        expect(outline.beatType).toBe(STORY_STRUCTURE.chapterBeatTypes[ch].type);
        expect(outline.tensionLevel).toBe(Math.min(10, 4 + Math.floor(ch / 2)));
        expect(outline.subchapterA.keyBeats).toHaveLength(3);
        expect(outline.subchapterB.keyBeats).toHaveLength(3);
        expect(outline.subchapterC.keyBeats).toHaveLength(3);
        expect(outline.summary).toContain(ABSOLUTE_FACTS.protagonist.fullName);
        expect(outline.summary).toContain(ABSOLUTE_FACTS.setting.city);
      }

      // Boundary inputs outside 1..12 degrade gracefully without throwing
      const ch0 = host._createChapterOutline(0, 'ROOT');
      expect(ch0.phase).toBe(STORY_STRUCTURE.pacing.chapters2to4.phase);
      expect(ch0.beatType).toBe('INVESTIGATION');
      expect(ch0.tensionLevel).toBe(4);

      const ch13 = host._createChapterOutline(13, 'ROOT');
      expect(ch13.phase).toBe(STORY_STRUCTURE.pacing.chapters11to12.phase);
      expect(ch13.beatType).toBe('INVESTIGATION');
      expect(ch13.tensionLevel).toBe(10); // Clamped at 10
    });

    test('ensureChapterOutline ensures story arc, caches outline by chapter+pathKey, and reuses cached outline', async () => {
      const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});
      const host = createHost();
      const first = await host.ensureChapterOutline(4, [{ choice: 'A' }]);
      expect(host.storyArc).toBeTruthy();
      expect(first.chapter).toBe(4);
      expect(first.pathKey).toBe('PATH_4_1');
      expect(first.beatType).toBe('RELATIONSHIP');

      const second = await host.ensureChapterOutline(4, [{ choice: 'A' }]);
      expect(second).toBe(first);
      expect(logSpy).toHaveBeenCalledTimes(1);
      logSpy.mockRestore();
    });
  });
});

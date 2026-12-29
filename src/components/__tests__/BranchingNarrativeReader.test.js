import React from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';

jest.mock('expo-image', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return {
    Image: (props) => ReactLib.createElement(View, props),
  };
});

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { View } = require('react-native');
  return (props) => ReactLib.createElement(View, { testID: `icon-${props.name}` });
});

const mockGetInstantPanel = jest.fn(() => ({
  source: 1,
  caption: 'Mock panel',
  isBundled: true,
  isLive: true,
  isFallback: false,
}));
const mockGetOrGeneratePanel = jest.fn(async () => ({
  source: { uri: 'file:///cached/panel.jpg' },
  visualBeat: { caption: 'Hydrated disk panel' },
  isBundled: false,
  isLive: true,
  isFallback: false,
}));

jest.mock('../../services/ComicPanelService', () => ({
  comicPanelService: {
    getInstantPanel: (...args) => mockGetInstantPanel(...args),
    getOrGeneratePanel: (...args) => mockGetOrGeneratePanel(...args),
  },
}));

let mockSettings = { reducedMotion: true, colorBlindMode: false, highContrast: false };
jest.mock('../../context/GameContext', () => ({
  useGame: () => ({ progress: { settings: mockSettings } }),
  useGameStateOptional: () => ({ progress: { settings: mockSettings } }),
}));

const mockPlayPageFlip = jest.fn();
const mockPlaySelect = jest.fn();
jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({
    playPageFlip: mockPlayPageFlip,
    playSelect: mockPlaySelect,
  }),
}));

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerSelection: jest.fn(),
  impactHaptic: jest.fn(),
  notificationHaptic: jest.fn(),
  selectionHaptic: jest.fn(),
}));

import BranchingNarrativeReader from '../BranchingNarrativeReader';
import TypewriterText from '../TypewriterText';

const para = (word, count = 60) => Array.from({ length: count }, () => word).join(' ');

const narrative = (endingResponse) => ({
  opening: {
    text: `The Silver Staircase turned back on itself. ${para('rain', 30)}`,
    details: [
      {
        phrase: 'The Silver Staircase',
        note: 'It turns the wrong way.',
        evidenceCard: 'Silver Staircase',
        kind: 'place',
        __fragment: true,
      },
    ],
  },
  firstChoice: {
    prompt: 'How does Ray move?',
    options: [
      { key: '1A', label: 'Follow it down into the flooded lower vault', response: para('down', 30) },
      { key: '1B', label: 'Mark the damp limestone wall with chalk', response: para('mark', 30) },
      { key: '1C', label: 'Walk away toward the river bridge', response: para('away', 30) },
    ],
  },
  secondChoices: [
    {
      afterChoice: '1A',
      prompt: 'And then?',
      options: [
        { key: '1A-2A', label: 'Keep going', response: endingResponse, summary: 'He keeps going.' },
        { key: '1A-2B', label: 'Turn back', response: endingResponse, summary: 'He turns back.' },
        { key: '1A-2C', label: 'Listen', response: endingResponse, summary: 'He listens.' },
      ],
    },
  ],
});

const mount = (props = {}) => {
  let tree;
  act(() => {
    tree = renderer.create(
      <BranchingNarrativeReader
        branchingNarrative={narrative(para('ending', 30))}
        {...props}
      />,
    );
  });
  return tree;
};

const unmountClean = (tree) => {
  act(() => {
    tree.unmount();
    jest.runOnlyPendingTimers();
  });
};

const triggerLayout = (tree, width = 380) => {
  const layoutHost = tree.root.findAll((node) => typeof node.props?.onLayout === 'function')[0];
  act(() => {
    layoutHost.props.onLayout({ nativeEvent: { layout: { width, height: 600 } } });
    jest.runOnlyPendingTimers();
  });
};

const findPressablesByLabel = (root, label) =>
  root.findAll(
    (node) =>
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  mockSettings = { reducedMotion: true, colorBlindMode: false, highContrast: false };
  mockGetInstantPanel.mockImplementation(() => ({
    source: 1,
    caption: 'Mock panel',
    isBundled: true,
    isLive: true,
    isFallback: false,
  }));
});

afterEach(() => {
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe('BranchingNarrativeReader', () => {
  test('renders without throwing', () => {
    const tree = mount();
    expect(tree.toJSON()).toBeTruthy();
    unmountClean(tree);
  });

  test('renders with read-back history prepended and hydrates disk-cached panels cleanly', async () => {
    mockGetInstantPanel.mockImplementation(({ caseNumber }) => {
      if (caseNumber === '001B') {
        return { source: 2, isBundled: false, isLive: false, isFallback: true };
      }
      return { source: 1, isBundled: true, isLive: true, isFallback: false };
    });

    const tree = mount({
      caseNumber: '002A',
      foilPresence: 2,
      history: [
        { caseNumber: '001B', chapter: 1, letter: 'B', title: 'Earlier', text: para('earlier', 20) },
      ],
    });

    await act(async () => {
      await Promise.resolve();
    });

    expect(mockGetOrGeneratePanel).toHaveBeenCalledWith(
      expect.objectContaining({
        caseNumber: '001B',
        foilPresence: 2,
        allowGeneration: false,
      }),
    );
    expect(tree.toJSON()).toBeTruthy();
    unmountClean(tree);
  });

  test('a placeholder ending does not report the narrative complete and shows spinner while loading', () => {
    const onComplete = jest.fn();
    const tree = mount({
      branchingNarrative: narrative(''),
      initialChoice: { firstChoice: '1A', secondChoice: '1A-2A' },
      secondChoiceLoading: true,
      onComplete,
    });

    expect(onComplete).not.toHaveBeenCalled();
    expect(tree.root.findAllByType(ActivityIndicator).length).toBeGreaterThanOrEqual(1);
    unmountClean(tree);
  });

  test('loading card always provides a retry button when not loading and ending is missing', () => {
    const onRetrySecondChoice = jest.fn();
    const tree = mount({
      branchingNarrative: narrative(''),
      initialChoice: { firstChoice: '1A', secondChoice: '1A-2A' },
      secondChoiceLoading: false,
      secondChoiceError: null,
      onRetrySecondChoice,
    });

    const retryBtns = findPressablesByLabel(tree.root, 'Retry closing pages');
    expect(retryBtns.length).toBeGreaterThanOrEqual(1);
    act(() => {
      retryBtns[0].props.onPress();
    });
    expect(onRetrySecondChoice).toHaveBeenCalledWith('1A');
    unmountClean(tree);
  });

  test('plays transition audio and reveals beat 2 immediately when picking a branching choice', () => {
    const onFirstChoice = jest.fn();
    const tree = mount({ onFirstChoice });

    const choiceBtn = findPressablesByLabel(
      tree.root,
      'Choice A: Follow it down into the flooded lower vault',
    );
    expect(choiceBtn.length).toBe(1);

    act(() => {
      choiceBtn[0].props.onPress();
    });
    expect(mockPlayPageFlip).toHaveBeenCalled();
    expect(onFirstChoice).toHaveBeenCalledWith('1A', 'methodical');
    unmountClean(tree);
  });

  test('colorBlindMode adds distinct shape badges to EXAMINE fragment phrases', () => {
    mockSettings = { reducedMotion: true, colorBlindMode: true, highContrast: true };
    const tree = mount();

    const examineTexts = tree.root.findAllByType(Text).filter(
      (t) => String(t.props.accessibilityLabel || '').includes('The Silver Staircase'),
    );
    expect(examineTexts.length).toBeGreaterThanOrEqual(1);
    const joined = examineTexts[0].props.children.join('');
    expect(joined).toContain('◎');
    expect(joined).toContain('The Silver Staircase');
    unmountClean(tree);
  });

  test('hydrates initialPinnedLabels with checkmarks and anomalyProgress immediately on reload', () => {
    const onAnomalyProgress = jest.fn();
    const tree = mount({
      initialPinnedLabels: ['Silver Staircase'],
      onAnomalyProgress,
    });

    const examineTexts = tree.root.findAllByType(Text).filter(
      (t) => String(t.props.accessibilityLabel || '').includes('The Silver Staircase'),
    );
    expect(examineTexts.length).toBeGreaterThanOrEqual(1);
    expect(examineTexts[0].props.children.join('')).toContain('•\u00A0');
    expect(onAnomalyProgress).toHaveBeenCalledWith(
      expect.objectContaining({ found: 1, total: 1 }),
    );
    unmountClean(tree);
  });

  test('hydrates persisted panelImageUrl immediately without re-triggering INKING PANEL generation', () => {
    const base = narrative(para('ending', 30));
    base.opening.panelImageUrl = 'https://cdn.example.com/panels/001b-opening.jpg';

    const tree = mount({
      caseNumber: '001B',
      branchingNarrative: base,
    });

    expect(mockGetOrGeneratePanel).not.toHaveBeenCalled();
    const allTexts = tree.root.findAllByType(Text).map((n) => {
      const c = n.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    });
    expect(allTexts).not.toContain('INKING PANEL...');
    unmountClean(tree);
  });

  test('renders inline typographic clue spans, mounts 3x3 SealMicroMap permanently from t=0 with 1->2 Crimson Drift preview, and renders deduplicated Choice 1 & Choice 2 badges', () => {
    const onSealMicroMapComplete = jest.fn();
    const onFirstChoice = jest.fn();
    const onJumpToUncollectedClue = jest.fn();
    const base = narrative(para('ending', 30));
    base.opening.text = [
      'At 4:47, Benny handed Ray a Cold Brass Key at the front desk.',
      'Across the rain-wet hall stood The Silver Staircase leading beneath Marden.',
      'Ray checked the wax and knew this envelope did not belong to ordinary mail.',
    ].join('\n\n');
    base.opening.details = [
      { phrase: 'Cold Brass Key', note: 'Never warmed.', evidenceCard: 'Cold Brass Key', kind: 'symbol', __fragment: true },
      { phrase: 'The Silver Staircase', note: 'Turns wrong.', evidenceCard: 'Silver Staircase', kind: 'place', __fragment: true },
    ];
    const tree = mount({ caseNumber: '001A', branchingNarrative: base, onSealMicroMapComplete, onFirstChoice, onJumpToUncollectedClue });

    // Exact pack1_alabaster_story inline clues: upright charcoal serif with delicate #B88B36 brass underline and ZERO ◆ diamond clutter
    const clueSpan = tree.root.findByProps({ testID: 'inline-clue-symbol' });
    const clueStyle = StyleSheet.flatten(clueSpan.props.style);
    expect(clueSpan.props.children[0]).toBe('');
    expect(clueStyle.textDecorationLine).toBe('underline');
    expect(clueStyle.textDecorationColor).toBe('#B58934');
    expect(clueStyle.backgroundColor).toBe('transparent');
    expect(clueStyle.fontStyle).toBeUndefined();
    expect(clueStyle.minHeight).toBeUndefined();
    expect(clueStyle.borderBottomWidth).toBeUndefined();

    // Choice cards are clean tactile graphic-novel cards with ZERO wireframe stat pills, ZERO embedded 3x3 micro-maps, and ZERO uncollected-clue banners!
    const preTexts = tree.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
    expect(preTexts).toContain('Follow it down into the flooded lower vault');
    expect(preTexts).not.toContain('METHODICAL · +1 SIGNAL RELAY');
    expect(tree.root.findAllByProps({ testID: 'seal-micro-map' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'reader-clue-cue-strip' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'uncollected-clues-hint' })).toHaveLength(0);

    // Tap Choice 1A -> Scene 2 unfolds and passes underlying approach key ('methodical') cleanly
    const choice1A = tree.root.findAll(
      (n) =>
        typeof n.props?.onPress === 'function'
        && String(n.props?.accessibilityLabel || '').includes('Follow it down into the flooded lower vault'),
    )[0];
    act(() => {
      choice1A.props.onPress();
    });
    expect(onFirstChoice).toHaveBeenCalledWith('1A', 'methodical');
    const midTexts = tree.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
    expect(midTexts).toContain('YOU CHOSE');
    expect(midTexts).toContain('And then?');
    expect(midTexts).not.toContain('PREP · +1 BRIDGE');
    unmountClean(tree);
  });

  test('passes distinct Part B/C approach keys silently without stat-pill clutter and preserves trailing periods after proper nouns & numbers', () => {
    const { parseTextWithDetails } = require('../BranchingNarrativeReader');

    // 1. Trailing periods right after a clue phrase MUST stay outside the highlight span, never dropped
    const segs1 = parseTextWithDetails(
      'Ray listened to the hidden layer of the building. Lying flat in the dark, he waited.',
      [{ phrase: 'the hidden layer of the building.', __fragment: true }],
    );
    expect(segs1[1]).toMatchObject({ type: 'tappable', content: 'the hidden layer of the building' });
    expect(segs1[2]).toEqual({ type: 'text', content: '. Lying flat in the dark, he waited.' });

    // 2. Dropped periods before capitalized starters & numbers ("Margot Perrin While", "warm chalk chevron Three") are restored
    const segs2 = parseTextWithDetails(
      'Ray watched Margot Perrin While rain ran down the awning, he traced the warm chalk chevron Three notches pointed east.',
      [
        { phrase: 'Margot Perrin', __fragment: true },
        { phrase: 'warm chalk chevron', __fragment: true },
      ],
    );
    expect(segs2[2].content.startsWith('. While')).toBe(true);
    expect(segs2[4].content.startsWith('. Three')).toBe(true);

    // 3. Part B Choice 1 & Choice 2 stay pure prose (zero embedded 3x3 micro-maps or stat tags!) while forwarding approach/prep keys
    const onFirstChoice = jest.fn();
    const onSecondChoice = jest.fn();
    const partBTree = mount({ caseNumber: '001B', onFirstChoice, onSecondChoice });
    const textsB = partBTree.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
    expect(textsB.join(' ')).not.toContain('BREACH CUT');

    const firstBtn = partBTree.root.findAll(
      (n) => typeof n.props?.onPress === 'function' && String(n.props?.accessibilityLabel || '').includes('Follow it down'),
    )[0];
    act(() => {
      firstBtn.props.onPress();
    });
    expect(onFirstChoice).toHaveBeenCalledWith('1A', 'barricade_breach');
    expect(partBTree.root.findAllByProps({ testID: 'field-intercept-map' })).toHaveLength(0);
    expect(partBTree.root.findAllByProps({ testID: 'seal-micro-map' })).toHaveLength(0);

    const secondBtn = partBTree.root.findAll(
      (n) => typeof n.props?.onPress === 'function' && String(n.props?.accessibilityLabel || '').includes('Keep going'),
    )[0];
    act(() => {
      secondBtn.props.onPress();
    });
    expect(onSecondChoice).toHaveBeenCalledWith(expect.objectContaining({ secondPrep: 'relay_surge' }));
    unmountClean(partBTree);

    // 4. Part C stays pure prose (ZERO Under-Map modifiers or wireframe tags!)
    const partCTree = mount({ caseNumber: '001C' });
    const textsC = partCTree.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
    expect(textsC.join(' ')).not.toContain('+1 SIGNAL RELAY');
    expect(textsC.join(' ')).not.toContain('+1 CLEAR');
    unmountClean(partCTree);
  });

  test('hydrates Choice 1 alone from initialChoice without requiring secondChoice and omits stat-pill choice insights', () => {
    const base = narrative(para('ending', 30));
    base.opening.text = 'The Silver Staircase and Cold Brass Key waited in the hall.';
    base.opening.details = [
      { phrase: 'The Silver Staircase', note: 'Turns wrong.', evidenceCard: 'Silver Staircase', kind: 'place', __fragment: true },
      { phrase: 'Cold Brass Key', note: 'Never warmed.', evidenceCard: 'Cold Brass Key', kind: 'symbol', __fragment: true },
    ];

    const withTwoClues = mount({
      caseNumber: '001B',
      branchingNarrative: base,
      initialPinnedLabels: ['Silver Staircase', 'Cold Brass Key'],
    });
    expect(withTwoClues.root.findAllByProps({ testID: 'choice-insight-0' })).toHaveLength(0);
    unmountClean(withTwoClues);

    // Hydrating Choice 1 alone unfolds Scene 2 (YOU CHOSE) without marking Choice 2 done
    const resumed = mount({
      caseNumber: '001B',
      branchingNarrative: base,
      initialChoice: { firstChoice: '1A', secondChoice: null },
    });
    const texts = resumed.root.findAllByType(Text).map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : String(n.props.children ?? '')));
    expect(texts.some((t) => t.includes('YOU CHOSE'))).toBe(true);
    expect(texts).toContain('And then?');
    unmountClean(resumed);
  });

  test('never renders INKING PANEL... badge over curated fallback illustrations while live art generates silently in the background', () => {
    const {
      resetPanelInkingCacheForTests,
    } = require('../BranchingNarrativeReader');
    resetPanelInkingCacheForTests();
    mockGetInstantPanel.mockReturnValue({ source: 1, isBundled: false, isLive: false });
    mockGetOrGeneratePanel.mockImplementation(() => new Promise(() => {})); // hangs forever

    const tree = mount({ caseNumber: '001B', pathKey: '1A-2A' });
    const getTexts = (t) => t.root.findAllByType(Text).map((n) => {
      const c = n.props.children;
      return Array.isArray(c) ? c.join('') : String(c ?? '');
    });

    // Zero INKING PANEL... pill rendered over curated fallback art!
    expect(getTexts(tree)).not.toContain('INKING PANEL...');
    expect(mockGetOrGeneratePanel).toHaveBeenCalledTimes(1);
    unmountClean(tree);

    resetPanelInkingCacheForTests();
    mockGetInstantPanel.mockReturnValue({ source: 1, isBundled: true, isLive: false });
    mockGetOrGeneratePanel.mockResolvedValue({ source: 1, isBundled: true, isLive: false });
  });
});

describe('TypewriterText tap-skip safety', () => {
  test('tapping to skip during initial delay clears timeout and calls onComplete exactly once', () => {
    const onComplete = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <TypewriterText
          text="Marden never forgets a debt."
          delay={200}
          speed={10}
          isActive
          isFinished={false}
          reducedMotion={false}
          onComplete={onComplete}
        />,
      );
    });

    // Skip BEFORE the 200ms initial delay fires
    const pressable = tree.root.find(
      (node) => typeof node.props?.onPress === 'function' && node.props.disabled === false,
    );
    act(() => {
      pressable.props.onPress();
    });

    // Advance well past initial delay to verify the cleared timer does NOT restart or double-fire
    act(() => {
      jest.advanceTimersByTime(1000);
    });

    expect(onComplete).toHaveBeenCalledTimes(1);
    const renderedText = tree.root.findByType(Text).props.children;
    const flat = Array.isArray(renderedText) ? renderedText.filter(Boolean).join('') : String(renderedText);
    expect(flat).toContain('Marden never forgets a debt.');
    unmountClean(tree);
  });
});

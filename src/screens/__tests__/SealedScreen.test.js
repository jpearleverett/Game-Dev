import React from 'react';
import { Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';

jest.mock('expo-image', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    Image: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'expo-image' }),
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return {
    LinearGradient: (props) => ReactLib.createElement(RNView, { ...props, testID: props.testID || 'linear-gradient' }),
  };
});

jest.mock('react-native-svg', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  const Stub = (props) => ReactLib.createElement(RNView, props);
  return {
    __esModule: true,
    default: Stub,
    Svg: Stub,
    Circle: Stub,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('../../utils/haptics', () => ({
  triggerLight: jest.fn(),
  triggerMedium: jest.fn(),
  triggerHeavy: jest.fn(),
  triggerSuccess: jest.fn(),
  triggerWarning: jest.fn(),
  triggerSelection: jest.fn(),
}));

jest.mock('../../context/AudioContext', () => ({
  useAudioOptional: () => ({ playSelect: jest.fn() }),
}));

let mockGameState = null;
jest.mock('../../context/GameContext', () => ({
  useGame: () => mockGameState,
  useGameStateOptional: () => mockGameState,
}));

import SealedScreen from '../SealedScreen';

function makeProgress(overrides = {}) {
  const storyOverrides = overrides.storyCampaign || {};
  const settingsOverrides = overrides.settings || {};
  const underMapOverrides = storyOverrides.underMap || {};
  return {
    premiumUnlocked: false,
    ...overrides,
    settings: {
      reducedMotion: true,
      dailyPacingEnabled: false,
      ...settingsOverrides,
    },
    storyCampaign: {
      chapter: 1,
      subchapter: 3,
      fullUnlock: false,
      nextStoryUnlockAt: null,
      underMap: {
        fragments: [
          { id: 'frag_symbol_wax', label: 'Wax Seal', kind: 'symbol', seen: 1 },
          { id: 'frag_place_fulton', label: 'Fulton Exchange', kind: 'place', seen: 1 },
        ],
        nodes: [
          { id: 'n1', revelation: 'Confirmed truth', unresolvedReading: false, foilClaimed: false },
          { id: 'n2', revelation: 'Blurred truth', unresolvedReading: true, foilClaimed: false },
          { id: 'n3', revelation: 'Foil truth', unresolvedReading: false, foilClaimed: true },
        ],
        theories: [{ chapter: 1, interpretation: 'Marden keeps a twin ledger.' }],
        ...underMapOverrides,
      },
      ...storyOverrides,
    },
  };
}

function getAllText(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    if (Array.isArray(ch)) {
      return ch.filter((c) => c !== null && c !== undefined && c !== false).join('');
    }
    return ch == null ? '' : String(ch);
  });
}

function findButton(tree, label) {
  return tree.root.find(
    (node) =>
      node.props?.accessibilityRole === 'button' &&
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === 'function',
  );
}

function mountSealed({ progress, routeParams = {} } = {}) {
  mockGameState = { progress: progress || makeProgress() };
  const navigation = {
    replace: jest.fn(),
    reset: jest.fn(),
    goBack: jest.fn(),
  };
  let tree;
  act(() => {
    tree = renderer.create(
      <SealedScreen
        navigation={navigation}
        route={{ params: { chapter: 1, nextCaseNumber: '002A', beliefTitle: 'The city remembers its debts.', ...routeParams } }}
      />,
    );
  });
  return { tree, navigation };
}

describe('SealedScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('renders sealed chapter summary with 3D lighthouse, counts only confirmed truths, and allows crossing when unlocked', () => {
    const { tree, navigation } = mountSealed();
    const texts = getAllText(tree);

    expect(tree.root.findByProps({ testID: 'sealed-lighthouse-3d' })).toBeTruthy();
    expect(tree.root.findByProps({ testID: 'sealed-brass-bezel' })).toBeTruthy();
    expect(texts).toContain('Case Sealed');
    expect(texts).toContain('CHAPTER 01 · DAWN AT MARDEN');
    expect(texts).toContain('“The city remembers its debts.”');
    // 2 clues, 1 confirmed truth (excludes blurred & foilClaimed), Chapter 002
    expect(texts).toContain('2');
    expect(texts).toContain('CLUES');
    expect(texts).toContain('1');
    expect(texts).toContain('TRUTHS');
    expect(texts).toContain('CHAPTER 002');
    expect(texts).toContain('Begin Case 002');

    const crossBtn = findButton(tree, 'Begin Case 002');
    act(() => {
      crossBtn.props.onPress();
    });
    expect(navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '002A' });

    const deskBtn = findButton(tree, 'Return to Harbor');
    act(() => {
      deskBtn.props.onPress();
    });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Desk' }] });

    act(() => tree.unmount());
  });

  test('holds the pacing gate cleanly when dailyPacingEnabled is true, unlock is in the future, and no full unlock is owned', () => {
    const futureIso = new Date(Date.now() + 6 * 3600 * 1000).toISOString();
    const progress = makeProgress({
      premiumUnlocked: false,
      settings: { dailyPacingEnabled: true },
      storyCampaign: {
        fullUnlock: false,
        nextStoryUnlockAt: futureIso,
      },
    });
    const { tree, navigation } = mountSealed({ progress });
    const texts = getAllText(tree);

    expect(texts).toContain(
      'Marden is still working through your reading. Return to the harbor when the tide turns.',
    );
    expect(texts).not.toContain('Begin Case 002');
    expect(texts).toContain('Return to Harbor');

    const deskBtn = findButton(tree, 'Return to Harbor');
    act(() => {
      deskBtn.props.onPress();
    });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Desk' }] });
    expect(navigation.replace).not.toHaveBeenCalled();

    act(() => tree.unmount());
  });

  test('respects hasFullUnlock(progress) for both premiumUnlocked and storyCampaign.fullUnlock', () => {
    const futureIso = new Date(Date.now() + 6 * 3600 * 1000).toISOString();

    // Case 1: premiumUnlocked = true
    const prem = mountSealed({
      progress: makeProgress({
        premiumUnlocked: true,
        settings: { dailyPacingEnabled: true },
        storyCampaign: { fullUnlock: false, nextStoryUnlockAt: futureIso },
      }),
    });
    const premTexts = getAllText(prem.tree);
    expect(premTexts).toContain('Begin Case 002');
    expect(premTexts).not.toContain(
      'Marden is still working through your reading. Return to the harbor when the tide turns.',
    );
    act(() => {
      findButton(prem.tree, 'Begin Case 002').props.onPress();
    });
    expect(prem.navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '002A' });
    act(() => prem.tree.unmount());

    // Case 2: storyCampaign.fullUnlock = true
    const camp = mountSealed({
      progress: makeProgress({
        premiumUnlocked: false,
        settings: { dailyPacingEnabled: true },
        storyCampaign: { fullUnlock: true, nextStoryUnlockAt: futureIso },
      }),
    });
    const campTexts = getAllText(camp.tree);
    expect(campTexts).toContain('Begin Case 002');
    expect(campTexts).not.toContain(
      'Marden is still working through your reading. Return to the harbor when the tide turns.',
    );
    act(() => {
      findButton(camp.tree, 'Begin Case 002').props.onPress();
    });
    expect(camp.navigation.replace).toHaveBeenCalledWith('CaseFile', { caseNumber: '002A' });
    act(() => camp.tree.unmount());
  });

  test('unlocks immediately when nextStoryUnlockAt has already elapsed', () => {
    const pastIso = new Date(Date.now() - 60 * 1000).toISOString();
    const { tree } = mountSealed({
      progress: makeProgress({
        premiumUnlocked: false,
        settings: { dailyPacingEnabled: true },
        storyCampaign: { fullUnlock: false, nextStoryUnlockAt: pastIso },
      }),
    });
    const texts = getAllText(tree);
    expect(texts).toContain('Begin Case 002');
    expect(texts).not.toContain(
      'Marden is still working through your reading. Return to the harbor when the tide turns.',
    );

    act(() => tree.unmount());
  });
});

import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';

let mockViewport = { width: 390, height: 844, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: () => mockViewport,
}));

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

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return (props) => ReactLib.createElement(RNView, { testID: `icon-${props.name}` });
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
    Line: Stub,
    Path: Stub,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

jest.mock('react-native-confetti-cannon', () => () => null);

jest.mock('react-native-view-shot', () => {
  const ReactLib = require('react');
  const { View: RNView } = require('react-native');
  return ReactLib.forwardRef((props, ref) => ReactLib.createElement(RNView, { ...props, ref }));
});

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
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

let mockGame = null;
jest.mock('../../context/GameContext', () => ({
  useGame: () => mockGame,
  useGameStateOptional: () => mockGame,
}));

import EndingScreen from '../EndingScreen';
import EndingGalleryScreen from '../EndingGalleryScreen';
import ComicPanelCard from '../../components/ComicPanelCard';
import { ENDINGS_LIST } from '../../data/endingsData';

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

describe('EndingScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockViewport = { width: 390, height: 844, scale: 2, fontScale: 1 };
  });

  test('displays effective clarity with grounded final reading and does not duplicate flavorLine in ComicPanelCard caption', () => {
    const ending = {
      id: 'ending_clear',
      variant: 'clear',
      kicker: 'CLEAR-EYED',
      title: 'The Map Made Whole',
      clarity: { resolved: 3, correct: 2, ratio: 2 / 3 },
      body: ['The rain eased over Fulton Exchange.'],
      flavorLine: 'Every pin on the corkboard aligned at dawn.',
    };

    mockGame = {
      progress: {
        settings: { reducedMotion: true },
        storyCampaign: {
          chapter: 12,
          endingId: 'ending_clear',
          underMap: {
            fragments: [],
            nodes: [],
            theories: [
              { chapter: 12, interpretation: 'Final read', correct: null, grounded: true },
              { chapter: 3, interpretation: 'Third read', correct: true },
              { chapter: 2, interpretation: 'Second read', correct: true },
              { chapter: 1, interpretation: 'First read', correct: false },
            ],
          },
        },
      },
    };

    const navigation = {
      reset: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn(() => false),
      getState: jest.fn(() => ({ index: 0, routes: [{ name: 'Ending' }] })),
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <EndingScreen navigation={navigation} route={{ params: { ending } }} />,
      );
    });

    const texts = getAllText(tree);
    // (2 + 0.5) / (3 + 0.5) = 2.5 / 3.5 = 71% effective clarity
    expect(texts).toContain(
      'You read the hidden world true 2 of 3 tested times (71% effective clarity with 1 final reading).',
    );

    // ComicPanelCard uses ending.title as caption, NOT ending.flavorLine
    const card = tree.root.findByType(ComicPanelCard);
    expect(card.props.caption).toBe('The Map Made Whole');
    expect(card.props.anomalyLevel).toBe('bleed');

    // flavorLine appears exactly once (in prose, not duplicated in ComicPanelCard caption)
    const flavorMatches = texts.filter((t) => t === 'Every pin on the corkboard aligned at dawn.');
    expect(flavorMatches).toHaveLength(1);

    // Default close resets to Desk
    expect(texts).toContain('CLOSE THE FILE');
    act(() => {
      findButton(tree, 'Close the file').props.onPress();
    });
    expect(navigation.reset).toHaveBeenCalledWith({ index: 0, routes: [{ name: 'Desk' }] });
    expect(navigation.goBack).not.toHaveBeenCalled();

    act(() => tree.unmount());
  });

  test('returns to EndingGallery via navigation.goBack() when fromGallery param or previous EndingGallery route is active', () => {
    const ending = {
      id: 'ending_half',
      variant: 'half',
      kicker: 'HALF-BLIND',
      title: 'A Map Half-Drawn',
      clarity: { resolved: 2, correct: 1, ratio: 0.5 },
      body: ['Half the map stayed in shadow.'],
    };

    mockGame = {
      progress: {
        settings: { reducedMotion: true },
        storyCampaign: { chapter: 12, underMap: { theories: [] } },
      },
    };

    // Case 1: explicit route.params.fromGallery
    const nav1 = {
      reset: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn(() => true),
      getState: jest.fn(() => ({ index: 0, routes: [{ name: 'Ending' }] })),
    };
    let tree1;
    act(() => {
      tree1 = renderer.create(
        <EndingScreen navigation={nav1} route={{ params: { ending, fromGallery: true } }} />,
      );
    });
    expect(getAllText(tree1)).toContain('BACK TO GALLERY');
    act(() => {
      findButton(tree1, 'Back to Gallery').props.onPress();
    });
    expect(nav1.goBack).toHaveBeenCalledTimes(1);
    expect(nav1.reset).not.toHaveBeenCalled();
    act(() => tree1.unmount());

    // Case 2: previous route in navigation stack is EndingGallery
    const nav2 = {
      reset: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn(() => true),
      getState: jest.fn(() => ({
        index: 1,
        routes: [{ name: 'EndingGallery' }, { name: 'Ending' }],
      })),
    };
    let tree2;
    act(() => {
      tree2 = renderer.create(
        <EndingScreen navigation={nav2} route={{ params: { ending } }} />,
      );
    });
    expect(getAllText(tree2)).toContain('BACK TO GALLERY');
    act(() => {
      findButton(tree2, 'Back to Gallery').props.onPress();
    });
    expect(nav2.goBack).toHaveBeenCalledTimes(1);
    expect(nav2.reset).not.toHaveBeenCalled();
    act(() => tree2.unmount());
  });
});

describe('EndingGalleryScreen', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGame = { progress: { settings: { reducedMotion: true } } };
  });

  test('computes true 2-column card width at both 390px and 412px viewport widths', () => {
    const checkViewport = (width, height, expectedCardWidth, expectedGap, containerPadding, gridPadding) => {
      mockViewport = { width, height, scale: 2, fontScale: 1 };
      let tree;
      act(() => {
        tree = renderer.create(
          <EndingGalleryScreen
            unlockedEndingIds={ENDINGS_LIST.map((e) => e.id)}
            endingDetails={{}}
            onBack={jest.fn()}
          />,
        );
      });

      const firstCard = findButton(tree, ENDINGS_LIST[0].title);
      const flatStyle = StyleSheet.flatten(
        typeof firstCard.props.style === 'function'
          ? firstCard.props.style({ pressed: false })
          : firstCard.props.style,
      );
      expect(flatStyle.width).toBe(expectedCardWidth);

      // Verify 2 cards + gap strictly fit inside ScreenSurface + ScrollView inner width
      const availableWidth = width - containerPadding * 2 - gridPadding * 2;
      expect(flatStyle.width * 2 + expectedGap).toBeLessThanOrEqual(availableWidth);

      act(() => tree.unmount());
    };

    // 390px: containerPadding=8, gridPadding=16, gridGap=16 -> available=342 -> cardWidth=163
    checkViewport(390, 844, 163, 16, 8, 16);
    // 412px: containerPadding=8, gridPadding=17, gridGap=17 -> available=362 -> cardWidth=172
    checkViewport(412, 915, 172, 17, 8, 17);
  });

  test('uses exact anomaly keys for ending_clear, ending_half, ending_deceived, and ending_unproven, and opens ComicPanelLightbox from EndingDetailView', () => {
    mockViewport = { width: 412, height: 915, scale: 2, fontScale: 1 };
    const expectedAnomalies = {
      ending_clear: 'bleed',
      ending_half: 'subtle',
      ending_deceived: 'fracture',
      ending_unproven: 'none',
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <EndingGalleryScreen
          unlockedEndingIds={ENDINGS_LIST.map((e) => e.id)}
          endingDetails={{}}
          onBack={jest.fn()}
          onSelectEnding={jest.fn()}
        />,
      );
    });

    for (const ending of ENDINGS_LIST) {
      act(() => {
        findButton(tree, ending.title).props.onPress();
      });

      const card = tree.root.findByType(ComicPanelCard);
      expect(card.props.anomalyLevel).toBe(expectedAnomalies[ending.id]);

      // Tap panel card inside EndingDetailView -> opens ComicPanelLightbox Modal
      expect(tree.root.findAllByType(Modal)).toHaveLength(0);
      act(() => {
        card.props.onPress();
      });
      const modal = tree.root.findByType(Modal);
      expect(modal.props.visible).toBe(true);
      expect(getAllText(tree)).toContain('MARDEN · ENDING ARCHIVE');

      // Close lightbox cleanly
      const closeBtn = tree.root.findByProps({ testID: 'lightbox-close-btn' });
      act(() => {
        closeBtn.props.onPress();
      });
      expect(tree.root.findAllByType(Modal)).toHaveLength(0);

      // Return to gallery grid for next ending check
      act(() => {
        findButton(tree, 'Back').props.onPress();
      });
    }

    act(() => tree.unmount());
  });
});

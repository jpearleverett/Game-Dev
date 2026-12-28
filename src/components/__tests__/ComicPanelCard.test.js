import React from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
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

const mockInsets = { top: 47, bottom: 34, left: 0, right: 0 };
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => mockInsets,
}));

import ComicPanelCard from '../ComicPanelCard';
import ComicPanelLightbox from '../ComicPanelLightbox';

function textContents(tree) {
  return tree.root.findAllByType(Text).map((node) => {
    const ch = node.props.children;
    return Array.isArray(ch) ? ch.join('') : String(ch ?? '');
  });
}

describe('ComicPanelCard', () => {
  test('renders non-overlapping flex top header row, caption without italic fontStyle, and applies caller style to outer Pressable', () => {
    const onPress = jest.fn();
    const callerStyle = { marginTop: 18, flex: 1 };
    let tree;
    act(() => {
      tree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'file:///panel.jpg' }}
          issueTag="ISSUE 01 · CASE 01A · SCENE I"
          caption="The rain ran upward across the brick."
          anomalyLevel="bleed"
          showInspectHint
          reducedMotion
          onPress={onPress}
          style={callerStyle}
        />,
      );
    });

    const texts = textContents(tree);
    expect(texts).toContain('ISSUE 01 · CASE 01A · SCENE I');
    expect(texts).not.toContain('TAP TO INSPECT');
    expect(texts).not.toContain('⤢ ZOOM');
    expect(tree.root.findByProps({ accessibilityRole: 'button' })).toBeTruthy();
    expect(texts).toContain('The rain ran upward across the brick.');

    // Caller style lands on the outermost Pressable host node, and pressing invokes onPress
    const rootJson = tree.toJSON();
    const resolvedRootStyle = StyleSheet.flatten(rootJson.props.style);
    expect(resolvedRootStyle.marginTop).toBe(18);
    expect(resolvedRootStyle.flex).toBe(1);

    const pressable = tree.root.findByProps({ accessibilityRole: 'button', onPress });
    act(() => {
      pressable.props.onPress();
    });
    expect(onPress).toHaveBeenCalledTimes(1);

    // Caption text must never combine fontStyle: 'italic' with custom non-italic Android font
    const captionNode = tree.root.findAllByType(Text).find(
      (n) => n.props.children === 'The rain ran upward across the brick.',
    );
    const captionStyle = StyleSheet.flatten(captionNode.props.style);
    expect(captionStyle.fontStyle).toBeUndefined();

    // Top header badges live inside a single flex row container (not overlapping absolutes)
    const rowViews = tree.root.findAllByType(View).filter((v) => {
      const flat = StyleSheet.flatten(v.props.style);
      return flat?.flexDirection === 'row' && flat?.justifyContent === 'space-between' && flat?.position === 'absolute';
    });
    expect(rowViews.length).toBe(1);

    act(() => tree.unmount());
  });

  test('hides badges and caption when compact={true}', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'file:///panel.jpg' }}
          issueTag="ISSUE 01 · CASE 01A"
          caption="Hidden caption"
          isInking
          showInspectHint
          compact
          reducedMotion
          onPress={() => {}}
        />,
      );
    });

    const texts = textContents(tree);
    expect(texts).not.toContain('ISSUE 01 · CASE 01A');
    expect(texts).not.toContain('INKING PANEL...');
    expect(texts).not.toContain('TAP TO INSPECT');
    expect(texts).not.toContain('Hidden caption');

    act(() => tree.unmount());
  });

  test('renders INKING PANEL... badge while loading', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <ComicPanelCard
          source={{ uri: 'file:///fallback.jpg' }}
          issueTag="ISSUE 02 · SCENE II"
          isInking
          reducedMotion
        />,
      );
    });

    const texts = textContents(tree);
    expect(texts).toContain('ISSUE 02 · SCENE II');
    expect(texts).toContain('INKING PANEL...');

    act(() => tree.unmount());
  });

  test('falls back cleanly from broken primary image URI to fallbackSource and then noir gradient', () => {
    const primary = { uri: 'file:///corrupt-cache.jpg' };
    const fallback = 42;
    let tree;
    act(() => {
      tree = renderer.create(
        <ComicPanelCard
          source={primary}
          fallbackSource={fallback}
          reducedMotion
        />,
      );
    });

    let img = tree.root.findByProps({ testID: 'expo-image' });
    expect(img.props.source).toBe(primary);
    expect(img.props.contentPosition).toEqual({ top: '18%', left: '50%' });

    // Trigger primary image error -> swaps to fallbackSource
    act(() => {
      img.props.onError();
    });
    img = tree.root.findByProps({ testID: 'expo-image' });
    expect(img.props.source).toBe(fallback);

    // Trigger fallback image error -> degrades cleanly to styled noir LinearGradient frame
    act(() => {
      img.props.onError();
    });
    expect(tree.root.findAllByProps({ testID: 'expo-image' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'linear-gradient' }).length).toBeGreaterThanOrEqual(2);

    act(() => tree.unmount());
  });
});

describe('ComicPanelLightbox', () => {
  test('returns null when hidden or source is null', () => {
    let tree;
    act(() => {
      tree = renderer.create(<ComicPanelLightbox visible={false} source={{ uri: 'file:///a.jpg' }} onClose={() => {}} />);
    });
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());

    act(() => {
      tree = renderer.create(<ComicPanelLightbox visible source={null} onClose={() => {}} />);
    });
    expect(tree.toJSON()).toBeNull();
    act(() => tree.unmount());
  });

  test('renders Modal with safe-area padding, >=44px CLOSE target, backdrop dismiss, and 1x<->2x double-tap zoom', () => {
    const onClose = jest.fn();
    let tree;
    act(() => {
      tree = renderer.create(
        <ComicPanelLightbox
          visible
          source={{ uri: 'file:///panel.jpg' }}
          issueTag="ISSUE 01 · CASE 01A"
          locationLabel="RAY'S OFFICE"
          caption="A black envelope on the oak desk."
          reducedMotion
          onClose={onClose}
        />,
      );
    });

    const modal = tree.root.findByType(Modal);
    expect(modal.props.visible).toBe(true);
    expect(modal.props.animationType).toBe('none');

    // Safe-area insets applied to top container (never flush at y=0)
    const paddedContainer = tree.root.findAllByType(View).find((v) => {
      const flat = StyleSheet.flatten(v.props.style);
      return flat?.paddingTop >= mockInsets.top + 10;
    });
    expect(paddedContainer).toBeTruthy();

    // CLOSE button has >= 44px height & >= 76px width and closes on press
    const closeBtn = tree.root.findByProps({ testID: 'lightbox-close-btn' });
    const closeStyle = StyleSheet.flatten(
      typeof closeBtn.props.style === 'function'
        ? closeBtn.props.style({ pressed: false })
        : closeBtn.props.style,
    );
    expect(closeStyle.minHeight).toBeGreaterThanOrEqual(44);
    expect(closeStyle.minWidth).toBeGreaterThanOrEqual(76);

    act(() => {
      closeBtn.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Backdrop press also closes cleanly and must NOT wrap lightbox-image-frame (zero nested buttons)
    const backdrop = tree.root.findByProps({ testID: 'lightbox-backdrop' });
    expect(backdrop.findAllByProps({ testID: 'lightbox-image-frame' })).toHaveLength(0);

    const hasNestedButton = (node, insideButton = false) => {
      if (!node || typeof node !== 'object') return false;
      const isBtn = node.props?.accessibilityRole === 'button';
      if (isBtn && insideButton) return true;
      return (node.children || []).some((child) => hasNestedButton(child, insideButton || isBtn));
    };
    expect(hasNestedButton(tree.toJSON())).toBe(false);

    act(() => {
      backdrop.props.onPress();
    });
    expect(onClose).toHaveBeenCalledTimes(2);

    // Double-tapping image frame toggles 1x <-> 2x zoom cleanly
    const imageFrame = tree.root.findByProps({ testID: 'lightbox-image-frame' });
    expect(textContents(tree)).toContain('DOUBLE-TAP TO ZOOM');
    act(() => {
      imageFrame.props.onPress();
      imageFrame.props.onPress();
    });
    expect(textContents(tree)).toContain('2X · DOUBLE-TAP TO RESET');

    // Explicit zoom button resets back to 1x
    const zoomBtn = tree.root.findByProps({ testID: 'lightbox-zoom-btn' });
    act(() => {
      zoomBtn.props.onPress();
    });
    expect(textContents(tree)).toContain('DOUBLE-TAP TO ZOOM');

    // Caption text has no Android-breaking fontStyle: 'italic'
    const captionNode = tree.root.findAllByType(Text).find(
      (n) => n.props.children === 'A black envelope on the oak desk.',
    );
    expect(StyleSheet.flatten(captionNode.props.style).fontStyle).toBeUndefined();

    act(() => tree.unmount());
  });
});

describe('pickLocationKeyFromContext & visualBible Wave 14 regressions', () => {
  const { pickLocationKeyFromContext } = require('../ComicPanelCard');
  const { buildComicPanelPrompt, VISUAL_CAST } = require('../../data/visualBible');

  test('Priority 1 explicit heading "5:18 PM, TULLY\'S BAR" returns tullys_bar even when excludeLocationKeys includes tullys_bar', () => {
    const loc = pickLocationKeyFromContext({
      caption: "5:18 PM, TULLY'S BAR",
      sceneText: 'Ray leaned over the bar as Tully pulled an old brass stamp wheel from behind the register.',
      excludeLocationKeys: ['tullys_bar'],
      sceneIndex: 1,
    });
    expect(loc).toBe('tullys_bar');

    // Strong Tully prose cues ("stamp wheel", "behind the bar", "cash register") also stay at tullys_bar
    const proseLoc = pickLocationKeyFromContext({
      caption: '5:22 PM, BACK COUNTER',
      sceneText: 'Ray inspected the stamp wheel behind the bar beside the cash register and cellar hatch.',
      excludeLocationKeys: ['tullys_bar'],
      sceneIndex: 2,
    });
    expect(proseLoc).toBe('tullys_bar');

    // Wave 16: "7:22 AM, CELLAR HATCH SEAM" + beer taps / keg foam prose MUST resolve to tullys_bar, NEVER civic_archive
    const cellarHatchLoc = pickLocationKeyFromContext({
      caption: '7:22 AM, CELLAR HATCH SEAM',
      sceneText: 'Behind the beer taps and mahogany counter, keg foam clung near the cellar hatch seam.',
      locationHint: 'civic_archive',
      excludeLocationKeys: ['tullys_bar'],
      sceneIndex: 1,
    });
    expect(cellarHatchLoc).toBe('tullys_bar');

    // "ABOVE TULLY'S BAR" still resolves to Ray's third-floor office
    const aboveLoc = pickLocationKeyFromContext({
      caption: "4:51 PM, OFFICE ABOVE TULLY'S BAR",
      sceneText: 'Ray examined the black envelope at his desk.',
      excludeLocationKeys: ['office'],
      sceneIndex: 0,
    });
    expect(aboveLoc).toBe('office');
  });

  test('visualBible locks recurring Tully anchor and auto-includes it on Tully bar beats', () => {
    expect(VISUAL_CAST.tully.description).toMatch(/58-year-old bartender/i);
    const prompt = buildComicPanelPrompt({
      locationKey: 'tullys_bar',
      subject: 'Tully sliding a ledger slip across the mahogany bar',
      action: 'Ray watching Tully wipe a glass behind the counter',
      lighting: 'dim amber bar glow',
      characters: ['protagonist'],
    });
    expect(prompt).toContain('Tully, a lean weathered 58-year-old bartender');
  });
});

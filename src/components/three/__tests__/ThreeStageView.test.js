import React from 'react';
import { Text, View } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import * as THREE from 'three';

import ThreeStageView from '../ThreeStageView';
import AlabasterHubScene from '../AlabasterHubScene';
import AlabasterLighthouseScene from '../AlabasterLighthouseScene';
import AlabasterUnderMapScene from '../AlabasterUnderMapScene';
import {
  buildUnderMapPuzzle,
  buildDailyUnderMapPuzzle,
  startDraftAt,
  extendDraftTo,
} from '../../../utils/underMapGrid';

const BLANK_MAP = { fragments: [], relations: [], connections: [], nodes: [] };

function makeMockRenderer() {
  return {
    setPixelRatio: jest.fn(),
    setSize: jest.fn(),
    setClearColor: jest.fn(),
    render: jest.fn(),
    dispose: jest.fn(),
  };
}

function makeCamera(width = 412, height = 640) {
  const cam = new THREE.PerspectiveCamera(36, width / height, 0.1, 120);
  cam.position.set(7.5, 8.5, 7.5);
  cam.lookAt(0, 0, 0);
  cam.updateMatrixWorld(true);
  cam.updateProjectionMatrix();
  return cam;
}

describe('Wave 21 Three.js 3D Stages (ThreeStageView, Hub, Lighthouse, UnderMap)', () => {
  test('ThreeStageView mounts, handles layout, and unmounts cleanly in Jest without crashing', () => {
    const onSetup = jest.fn();
    const onFrame = jest.fn();

    let tree;
    act(() => {
      tree = renderer.create(
        <ThreeStageView
          sceneName="unit_test_stage"
          testID="three-stage-unit"
          onSetup={onSetup}
          onFrame={onFrame}
          fallback={<View testID="stage-fallback"><Text>Fallback</Text></View>}
        />,
      );
    });

    const stage = tree.root.findByProps({ testID: 'three-stage-unit' });
    expect(stage).toBeTruthy();

    act(() => {
      stage.props.onLayout?.({ nativeEvent: { layout: { width: 412, height: 480 } } });
    });

    act(() => {
      tree.unmount();
    });
  });

  test('AlabasterHubScene builds 3D watchtower monument, projects callout anchors, and disposes cleanly', () => {
    const onAnchorsProjected = jest.fn();

    let tree;
    act(() => {
      tree = renderer.create(
        <AlabasterHubScene
          testID="hub-3d-test"
          onAnchorsProjected={onAnchorsProjected}
        />,
      );
    });

    const stage = tree.root.findByType(ThreeStageView);
    expect(stage).toBeTruthy();

    const scene = new THREE.Scene();
    const camera = makeCamera(412, 520);
    const mockRenderer = makeMockRenderer();

    const cleanup = stage.props.onSetup({
      THREE,
      scene,
      camera,
      renderer: mockRenderer,
      width: 412,
      height: 520,
    });
    expect(scene.children.length).toBeGreaterThan(0);

    stage.props.onFrame({
      THREE,
      scene,
      camera,
      renderer: mockRenderer,
      width: 412,
      height: 520,
      elapsed: 1.0,
      delta: 0.016,
      gyro: { x: 0.2, y: -0.1 },
    });

    expect(onAnchorsProjected).toHaveBeenCalled();
    const anchors = onAnchorsProjected.mock.calls[0][0];
    expect(anchors).toHaveProperty('caseAnchor');
    expect(anchors).toHaveProperty('dailyAnchor');
    expect(anchors).toHaveProperty('archiveAnchor');
    expect(Number.isFinite(anchors.caseAnchor.x)).toBe(true);
    expect(Number.isFinite(anchors.caseAnchor.y)).toBe(true);

    if (typeof cleanup === 'function') cleanup();
    act(() => {
      tree.unmount();
    });
  });

  test('AlabasterLighthouseScene builds 3D coastal lighthouse, sweeps lantern beam, and disposes cleanly', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <AlabasterLighthouseScene testID="lighthouse-3d-test" />,
      );
    });

    const stage = tree.root.findByType(ThreeStageView);
    expect(stage).toBeTruthy();

    const scene = new THREE.Scene();
    const camera = makeCamera(412, 360);
    const mockRenderer = makeMockRenderer();

    const cleanup = stage.props.onSetup({
      THREE,
      scene,
      camera,
      renderer: mockRenderer,
      width: 412,
      height: 360,
    });
    expect(scene.children.length).toBeGreaterThan(0);

    stage.props.onFrame({
      THREE,
      scene,
      camera,
      renderer: mockRenderer,
      width: 412,
      height: 360,
      elapsed: 0.75,
      delta: 0.016,
      gyro: { x: 0, y: 0 },
    });

    if (typeof cleanup === 'function') cleanup();
    act(() => {
      tree.unmount();
    });
  });

  test('AlabasterUnderMapScene builds 5x5 Tier 1 & 7x7 Tier 4 3D boards, projects all tiles, handles pointer raycasts, and disposes cleanly', () => {
    const blankMap = BLANK_MAP;
    const tier1 = buildUnderMapPuzzle({
      map: blankMap,
      chapter: 1,
      caseNumber: '001A',
      mode: 'story',
      seedSalt: 0,
    });
    const tier4 = buildDailyUnderMapPuzzle({
      map: blankMap,
      caseNumber: '2026-12-27',
      difficulty: 'hard',
      seedSalt: 0,
    });
    // Lock 1 pair + add 1 bridge on tier4 so aqueduct bridge + canal meshes exercise too
    let tier4Active = startDraftAt(tier4, tier4.pairs[0].a.r, tier4.pairs[0].a.c);
    for (let i = 1; i < tier4.pairs[0].solutionRoute.length; i += 1) {
      const pt = tier4.pairs[0].solutionRoute[i];
      tier4Active = extendDraftTo(tier4Active, pt.r, pt.c);
    }
    const bridgePt = tier4.pairs[0].solutionRoute[1];
    tier4Active = {
      ...tier4Active,
      bridges: { [`${bridgePt.r},${bridgePt.c}`]: true },
    };

    for (const { puzzle, expectedCells, quarterTurn } of [
      { puzzle: tier1, expectedCells: 25, quarterTurn: 0 },
      { puzzle: tier4Active, expectedCells: 49, quarterTurn: 1 },
    ]) {
      const onProjectedCells = jest.fn();
      const onStartDrag = jest.fn();
      const onDragEnter = jest.fn();
      const onEndDrag = jest.fn();
      const onCellTap = jest.fn();

      let tree;
      act(() => {
        tree = renderer.create(
          <AlabasterUnderMapScene
            puzzle={puzzle}
            cameraQuarterTurn={quarterTurn}
            onProjectedCells={onProjectedCells}
            onStartDrag={onStartDrag}
            onDragEnter={onDragEnter}
            onEndDrag={onEndDrag}
            onCellTap={onCellTap}
          />,
        );
      });

      const stage = tree.root.findByType(ThreeStageView);
      const scene = new THREE.Scene();
      const camera = makeCamera(412, 460);
      const mockRenderer = makeMockRenderer();

      const cleanup = stage.props.onSetup({
        THREE,
        scene,
        camera,
        renderer: mockRenderer,
        width: 412,
        height: 460,
      });
      expect(scene.children.length).toBeGreaterThan(0);

      stage.props.onFrame({
        THREE,
        scene,
        camera,
        renderer: mockRenderer,
        width: 412,
        height: 460,
        elapsed: 0.5,
        delta: 0.016,
        gyro: { x: 0.1, y: -0.1 },
      });

      expect(onProjectedCells).toHaveBeenCalled();
      const projected = onProjectedCells.mock.calls[onProjectedCells.mock.calls.length - 1][0];
      expect(Object.keys(projected)).toHaveLength(expectedCells);

      // Simulate pointer raycast tap at viewport center (hits center tile!)
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
      const evt = {
        x: 206,
        y: 230,
        width: 412,
        height: 460,
        ndcX: 0,
        ndcY: 0,
        camera,
        scene,
        THREE,
        raycaster,
      };
      stage.props.onPointerDown?.(evt);
      stage.props.onPointerMove?.(evt);
      stage.props.onPointerUp?.(evt);

      if (typeof cleanup === 'function') cleanup();
      act(() => {
        tree.unmount();
      });
    }
  });
});

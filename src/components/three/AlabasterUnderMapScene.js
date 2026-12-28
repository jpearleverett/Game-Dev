/**
 * AlabasterUnderMapScene - Real-Time Three.js 3D Carved Alabaster Pipe Diorama.
 *
 * Visual Aesthetic: Monument Valley x Hitman GO ("Alabaster & Rain")
 *  - Floating extruded carved alabaster slab with subtle back-edge ornamental arches.
 *  - Beveled warm-alabaster tile plinths, tall stepped stone towers (walls),
 *    5 distinct sculptural 3D pair endpoint totems, recessed glowing liquid-light canals,
 *    miniature carved alabaster aqueduct bridges, obsidian-crimson breach spires,
 *    translucent pale-ice freeze prisms, and brass compass signal relays.
 *  - Smooth 90-degree orbital rotation + Pixel 10 Pro gyroscope parallax (+/-4 deg).
 *  - Exact ray-plane touch-to-(r,c) dragging/tapping at ANY rotation angle +
 *    live 2D screen-coordinate projection for accessible overlays.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';

import ThreeStageView from './ThreeStageView';
import {
  TILE_SIZE,
  TILE_STEP,
  TILE_TOP_Y,
  dampValue,
  gridCellToWorld,
  intersectBoardPlane,
  projectWorldToScreen,
  quarterTurnToAzimuth,
  worldPointToGridCell,
} from '../../utils/iso3DMath';
import {
  CELL,
  cellKey,
  getAnchorAt,
  getValidToolTargets,
} from '../../utils/underMapGrid';
import * as gridApi from '../../utils/underMapGrid';

export const ALABASTER_PAIR_COLORS = [
  '#F2C249', // 0: Liquid Amber Brass Lantern
  '#44E2D9', // 1: Sea-Glass Cyan Crystal Prism
  '#C93B3B', // 2: Crimson Wax Obelisk
  '#9B7EEB', // 3: Moonstone Spire
  '#3EC48E', // 4: Jade Sundial
];

const PAIR_HEX_NUM = [0xf2c249, 0x44e2d9, 0xc93b3b, 0x9b7eeb, 0x3ec48e];

function getPairColorHex(pair, idx) {
  if (typeof idx === 'number' && idx >= 0 && idx < PAIR_HEX_NUM.length) {
    return PAIR_HEX_NUM[idx];
  }
  return PAIR_HEX_NUM[0];
}

function disposeObjectSubtree(root, sharedSet) {
  if (!root) return;
  while (root.children.length > 0) {
    const child = root.children[0];
    root.remove(child);
    if (child.children && child.children.length > 0) {
      disposeObjectSubtree(child, sharedSet);
    }
    if (child.geometry && (!sharedSet || !sharedSet.has(child.geometry))) {
      try { child.geometry.dispose(); } catch (_e) { /* ignore */ }
    }
    if (child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((m) => {
        if (m && (!sharedSet || !sharedSet.has(m))) {
          try { m.dispose(); } catch (_e) { /* ignore */ }
        }
      });
    }
  }
}

function buildTotemGroup(THREE, pairIdx, colorHex, locked, claimed, sharedGeo, sharedMat) {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: claimed ? 0x9e242c : colorHex,
    emissive: claimed ? 0x5c1118 : colorHex,
    emissiveIntensity: locked ? 0.82 : claimed ? 0.35 : 0.48,
    roughness: 0.28,
    metalness: pairIdx === 0 || pairIdx === 4 ? 0.42 : 0.16,
  });

  // Carved alabaster socket pedestal
  const ped = new THREE.Mesh(sharedGeo.pedestal, sharedMat.alabasterLit);
  ped.position.y = 0.06;
  g.add(ped);

  // Glowing plinth ring
  const ring = new THREE.Mesh(sharedGeo.plinthRing, accentMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.13;
  ring.name = 'plinthRing';
  g.add(ring);

  const bodyGroup = new THREE.Group();
  bodyGroup.position.y = 0.13;
  bodyGroup.name = 'totemBody';

  if (claimed) {
    // Crimson wax claim cap over totem
    const sealCap = new THREE.Mesh(sharedGeo.waxSealCap, sharedMat.crimsonWax);
    sealCap.position.y = 0.2;
    bodyGroup.add(sealCap);
  } else if (pairIdx === 0) {
    // 0: 3D Brass Street Lantern
    const stem = new THREE.Mesh(sharedGeo.lanternStem, sharedMat.bronze);
    stem.position.y = 0.22;
    bodyGroup.add(stem);

    const flame = new THREE.Mesh(sharedGeo.lanternCore, accentMat);
    flame.position.y = 0.44;
    bodyGroup.add(flame);

    const roof = new THREE.Mesh(sharedGeo.lanternRoof, sharedMat.bronze);
    roof.position.y = 0.6;
    bodyGroup.add(roof);
  } else if (pairIdx === 1) {
    // 1: 3D Faceted Cyan Crystal Prism (spins gently in onFrame!)
    const crystal = new THREE.Mesh(sharedGeo.crystalPrism, accentMat);
    crystal.position.y = 0.4;
    crystal.name = 'spinPrism';
    bodyGroup.add(crystal);
  } else if (pairIdx === 2) {
    // 2: 3D Carved Crimson Wax Obelisk
    const shaft = new THREE.Mesh(sharedGeo.obeliskShaft, accentMat);
    shaft.position.y = 0.3;
    bodyGroup.add(shaft);

    const collar = new THREE.Mesh(sharedGeo.obeliskCollar, sharedMat.brassGold);
    collar.position.y = 0.56;
    bodyGroup.add(collar);

    const cap = new THREE.Mesh(sharedGeo.obeliskTip, accentMat);
    cap.position.y = 0.68;
    bodyGroup.add(cap);
  } else if (pairIdx === 3) {
    // 3: 3D Carved Moonstone Spire
    const col = new THREE.Mesh(sharedGeo.spireColumn, sharedMat.alabasterMid);
    col.position.y = 0.24;
    bodyGroup.add(col);

    const orb = new THREE.Mesh(sharedGeo.moonstoneOrb, accentMat);
    orb.position.y = 0.56;
    orb.name = 'floatOrb';
    bodyGroup.add(orb);
  } else {
    // 4: 3D Carved Jade Sundial
    const disc = new THREE.Mesh(sharedGeo.sundialDisc, accentMat);
    disc.position.y = 0.16;
    bodyGroup.add(disc);

    const gnomon = new THREE.Mesh(sharedGeo.sundialGnomon, sharedMat.brassGold);
    gnomon.position.y = 0.34;
    gnomon.rotation.y = Math.PI / 4;
    bodyGroup.add(gnomon);
  }

  g.add(bodyGroup);
  return g;
}

function addCanalPath(THREE, parent, points, size, colorHex, bridges, isDraft, sharedGeo, sharedMat) {
  if (!Array.isArray(points) || points.length === 0) return;

  const glowMat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: isDraft ? 0.95 : 0.72,
    roughness: 0.18,
    metalness: 0.08,
  });

  const coreMat = sharedMat.liquidCore;
  const baseY = TILE_TOP_Y + 0.035;

  const isCellBridgedUpper = (idx) => {
    if (idx <= 0 || idx >= points.length - 1) return false;
    const pt = points[idx];
    return Boolean(bridges?.[cellKey(pt.r, pt.c)]);
  };

  for (let i = 0; i < points.length; i += 1) {
    const pt = points[i];
    const pos = gridCellToWorld(pt.r, pt.c, size, TILE_STEP);
    const liftY = isCellBridgedUpper(i) ? 0.34 : 0;

    // Circular mitered node joint at every cell center
    const joint = new THREE.Mesh(sharedGeo.canalJoint, glowMat);
    joint.position.set(pos.x, baseY + liftY, pos.z);
    parent.add(joint);

    const jointCore = new THREE.Mesh(sharedGeo.canalJointCore, coreMat);
    jointCore.position.set(pos.x, baseY + liftY + 0.02, pos.z);
    parent.add(jointCore);

    if (i > 0) {
      const prev = points[i - 1];
      const prevPos = gridCellToWorld(prev.r, prev.c, size, TILE_STEP);
      const prevLiftY = isCellBridgedUpper(i - 1) ? 0.34 : 0;
      const mx = (pos.x + prevPos.x) / 2;
      const mz = (pos.z + prevPos.z) / 2;
      const my = baseY + (liftY + prevLiftY) / 2;
      const dx = pos.x - prevPos.x;
      const dz = pos.z - prevPos.z;
      const dy = liftY - prevLiftY;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);

      const seg = new THREE.Mesh(sharedGeo.unitBox, glowMat);
      seg.scale.set(0.32, 0.065, len);
      seg.position.set(mx, my, mz);
      seg.lookAt(pos.x, baseY + liftY, pos.z);
      parent.add(seg);

      const coreSeg = new THREE.Mesh(sharedGeo.unitBox, coreMat);
      coreSeg.scale.set(0.13, 0.045, len + 0.02);
      coreSeg.position.set(mx, my + 0.024, mz);
      coreSeg.lookAt(pos.x, baseY + liftY + 0.024, pos.z);
      parent.add(coreSeg);
    }
  }
}

export default function AlabasterUnderMapScene({
  puzzle,
  cameraQuarterTurn = 0,
  reducedMotion = false,
  celebrateMastery = false,
  previewTelegraph = null,
  lockedPulsePairId = null,
  toolImpact = null,
  crimsonSurge = null,
  blockedAnchorCells = [],
  blockedBumpCell = null,
  onStartDrag,
  onDragEnter,
  onEndDrag,
  onCellTap,
  onInspectAnchor,
  onProjectedCells,
  fallback = null,
  style,
}) {
  const stateRef = useRef({
    puzzle,
    cameraQuarterTurn,
    reducedMotion,
    celebrateMastery,
    previewTelegraph,
    lockedPulsePairId,
    toolImpact,
    crimsonSurge,
    blockedAnchorCells,
    blockedBumpCell,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    onProjectedCells,
  });
  stateRef.current = {
    puzzle,
    cameraQuarterTurn,
    reducedMotion,
    celebrateMastery,
    previewTelegraph,
    lockedPulsePairId,
    toolImpact,
    crimsonSurge,
    blockedAnchorCells,
    blockedBumpCell,
    onStartDrag,
    onDragEnter,
    onEndDrag,
    onCellTap,
    onInspectAnchor,
    onProjectedCells,
  };

  const sceneCtxRef = useRef(null);
  const pointerStateRef = useRef({
    down: false,
    dragging: false,
    downX: 0,
    downY: 0,
    originCell: null,
    lastCellKey: null,
  });

  const rebuildSceneGeometry = useCallback(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const { THREE, islandGroup, dynamicGroup, sharedGeo, sharedMat, sharedSet } = ctx;
    const {
      puzzle: puz,
      previewTelegraph: pTele,
      blockedAnchorCells: blockedAnchors,
      blockedBumpCell: bumpCell,
    } = stateRef.current;
    if (!puz || !Array.isArray(puz.cells)) return;

    const size = Math.max(1, Number(puz.size || puz.cells.length || 5));

    // Rebuild static floating alabaster slab ONLY if grid size changed!
    if (ctx.builtSize !== size) {
      ctx.builtSize = size;
      disposeObjectSubtree(islandGroup, sharedSet);

      const boardSpan = size * TILE_STEP + 0.56;
      const topSlab = new THREE.Mesh(
        new THREE.BoxGeometry(boardSpan, 0.34, boardSpan),
        sharedMat.alabasterBase,
      );
      topSlab.position.y = -0.17;
      islandGroup.add(topSlab);

      const midPlinth = new THREE.Mesh(
        new THREE.BoxGeometry(boardSpan * 0.9, 0.36, boardSpan * 0.9),
        sharedMat.alabasterMid,
      );
      midPlinth.position.y = -0.5;
      islandGroup.add(midPlinth);

      const lowerKeel = new THREE.Mesh(
        new THREE.BoxGeometry(boardSpan * 0.72, 0.34, boardSpan * 0.72),
        sharedMat.alabasterShadow,
      );
      lowerKeel.position.y = -0.82;
      islandGroup.add(lowerKeel);

      // Soft 4-ring feathered radial mist shadow melting cleanly into coastal twilight (zero hard oval edge!)
      const shadowLayers = [
        { scale: 0.44, opacity: 0.11, y: -1.36 },
        { scale: 0.58, opacity: 0.08, y: -1.39 },
        { scale: 0.72, opacity: 0.05, y: -1.42 },
        { scale: 0.88, opacity: 0.025, y: -1.45 },
      ];
      shadowLayers.forEach((layer) => {
        const ringDisc = new THREE.Mesh(
          new THREE.CircleGeometry(boardSpan * layer.scale, 36),
          new THREE.MeshBasicMaterial({
            color: 0x1e2b36,
            transparent: true,
            opacity: layer.opacity,
            depthWrite: false,
          }),
        );
        ringDisc.rotation.x = -Math.PI / 2;
        ringDisc.position.y = layer.y;
        islandGroup.add(ringDisc);
      });

      // Subtle Monument Valley ornamental arches along back outer corner (-X, -Z), never blocking playable cells!
      const archOffset = boardSpan * 0.5 + 0.14;
      [-boardSpan * 0.28, boardSpan * 0.24].forEach((along) => {
        const pierL = new THREE.Mesh(sharedGeo.archPier, sharedMat.alabasterLit);
        pierL.position.set(along - 0.26, 0.32, -archOffset);
        islandGroup.add(pierL);

        const pierR = new THREE.Mesh(sharedGeo.archPier, sharedMat.alabasterLit);
        pierR.position.set(along + 0.26, 0.32, -archOffset);
        islandGroup.add(pierR);

        const lintel = new THREE.Mesh(sharedGeo.archLintel, sharedMat.alabasterBase);
        lintel.position.set(along, 0.7, -archOffset);
        islandGroup.add(lintel);
      });
    }

    // Rebuild dynamic board pieces cleanly
    disposeObjectSubtree(dynamicGroup, sharedSet);
    ctx.tileMeshes.clear();
    ctx.spinningPrisms = [];
    ctx.floatingOrbs = [];
    ctx.pulseTargets = [];
    ctx.breachSpires = [];

    const pairs = puz.pairs || [];
    const lockedPaths = puz.lockedPaths || {};
    const claimedByRival = puz.claimedByRival || {};
    const bridges = puz.bridges || {};
    const claimedRelays = puz.claimedRelays || {};
    const draft = puz.draft || null;
    const activeTool = puz.activeTool || null;
    const rivalFrozenTurns = Number(puz.rivalFrozenTurns || 0);
    const stunnedBreaches = puz.stunnedBreaches || {};
    const effectiveTelegraph = pTele?.active ? pTele : puz.telegraph;

    const draftSet = new Set((draft?.path || []).map((pt) => cellKey(pt.r, pt.c)));
    const validTargets = getValidToolTargets(puz, activeTool);
    const bridgeClasses = activeTool === 'bridge' && typeof gridApi.getBridgeCandidateClasses === 'function'
      ? gridApi.getBridgeCandidateClasses(puz)
      : null;
    const crossingSet = new Set(bridgeClasses?.crossingTargets || []);
    const openBridgeSet = new Set(bridgeClasses?.openTargets || []);
    const blockedAnchorSet = new Set((blockedAnchors || []).map((ba) => cellKey(ba.r, ba.c)));
    const bumpKey = bumpCell ? cellKey(bumpCell.r, bumpCell.c) : null;

    // Telegraph steps lookup
    const teleSteps = [];
    if (Array.isArray(effectiveTelegraph?.breachTelegraphs) && effectiveTelegraph.breachTelegraphs.length > 0) {
      effectiveTelegraph.breachTelegraphs.forEach((bt) => {
        if (!bt || bt.stunned || !Array.isArray(bt.steps)) return;
        bt.steps.forEach((s) => teleSteps.push(s));
      });
    } else if (Array.isArray(effectiveTelegraph?.steps)) {
      effectiveTelegraph.steps.forEach((s) => teleSteps.push(s));
    }
    const teleByKey = {};
    teleSteps.forEach((s) => {
      if (s?.key && !teleByKey[s.key]) teleByKey[s.key] = s;
    });

    // 1. Beveled Alabaster Tile Plinths, Walls, Breaches, Relays, Bridges & Tool Targets
    for (let r = 0; r < size; r += 1) {
      const row = puz.cells[r] || [];
      for (let c = 0; c < size; c += 1) {
        const cellType = row[c];
        const k = cellKey(r, c);
        const { x, z } = gridCellToWorld(r, c, size, TILE_STEP);
        const isCrimson = cellType === CELL.CRIMSON;
        const isBreach = cellType === CELL.BREACH;
        const isBlocked = cellType === CELL.BLOCKED;
        const isRelay = cellType === CELL.RELAY;
        const isBridged = Boolean(bridges[k]);
        const isInDraft = draftSet.has(k);
        const isBumped = bumpKey === k;

        const tileMat = isBumped
          ? sharedMat.bumpCrimson
          : isCrimson || isBreach
            ? sharedMat.obsidianCrimson
            : isInDraft
              ? sharedMat.alabasterHover
              : sharedMat.alabasterLit;

        const tile = new THREE.Mesh(sharedGeo.tilePlinth, tileMat);
        const targetY = 0.1 + (isInDraft ? 0.05 : 0);
        tile.position.set(x, targetY, z);
        dynamicGroup.add(tile);
        ctx.tileMeshes.set(k, { mesh: tile, baseY: 0.1, targetY, isBumped });

        // Carved Alabaster Wall Tower (CELL.BLOCKED)
        if (isBlocked) {
          const base = new THREE.Mesh(sharedGeo.wallBase, sharedMat.alabasterBase);
          base.position.set(x, TILE_TOP_Y + 0.24, z);
          dynamicGroup.add(base);

          const turret = new THREE.Mesh(sharedGeo.wallTurret, sharedMat.alabasterLit);
          turret.position.set(x, TILE_TOP_Y + 0.56, z);
          dynamicGroup.add(turret);

          const cap = new THREE.Mesh(sharedGeo.wallCap, sharedMat.alabasterMid);
          cap.position.set(x, TILE_TOP_Y + 0.72, z);
          dynamicGroup.add(cap);

          const door = new THREE.Mesh(sharedGeo.wallDoor, sharedMat.slateRecess);
          door.position.set(x, TILE_TOP_Y + 0.22, z + 0.43);
          dynamicGroup.add(door);
        }

        // Signal Relay Carved Brass Compass Medallion (Tier 3+/4)
        if (isRelay) {
          const relayLit = Boolean(claimedRelays[k]);
          const disc = new THREE.Mesh(
            sharedGeo.relayDisc,
            relayLit ? sharedMat.brassGoldLit : sharedMat.cyanBrass,
          );
          disc.position.set(x, TILE_TOP_Y + 0.025, z);
          dynamicGroup.add(disc);
        }

        // Miniature 3D Carved Alabaster Arched Aqueduct Bridge
        if (isBridged) {
          const pierA = new THREE.Mesh(sharedGeo.bridgePier, sharedMat.alabasterLit);
          pierA.position.set(x - 0.36, TILE_TOP_Y + 0.16, z);
          dynamicGroup.add(pierA);

          const pierB = new THREE.Mesh(sharedGeo.bridgePier, sharedMat.alabasterLit);
          pierB.position.set(x + 0.36, TILE_TOP_Y + 0.16, z);
          dynamicGroup.add(pierB);

          const deck = new THREE.Mesh(sharedGeo.bridgeDeck, sharedMat.alabasterBase);
          deck.position.set(x, TILE_TOP_Y + 0.32, z);
          dynamicGroup.add(deck);

          const railA = new THREE.Mesh(sharedGeo.bridgeRail, sharedMat.brassGold);
          railA.position.set(x, TILE_TOP_Y + 0.37, z - 0.22);
          dynamicGroup.add(railA);

          const railB = new THREE.Mesh(sharedGeo.bridgeRail, sharedMat.brassGold);
          railB.position.set(x, TILE_TOP_Y + 0.37, z + 0.22);
          dynamicGroup.add(railB);
        }

        // Crimson Breach Obsidian Ink Pool + Pulsing Sculpted Crimson Spire + Freeze Prism
        if (isBreach) {
          const pool = new THREE.Mesh(sharedGeo.breachPool, sharedMat.obsidianPool);
          pool.position.set(x, TILE_TOP_Y + 0.015, z);
          dynamicGroup.add(pool);

          const spire = new THREE.Mesh(sharedGeo.breachSpire, sharedMat.crimsonSpire);
          spire.position.set(x, TILE_TOP_Y + 0.36, z);
          dynamicGroup.add(spire);
          ctx.breachSpires.push(spire);

          const isStunned = Number(stunnedBreaches[k] || 0) > 0;
          if (rivalFrozenTurns > 0 || isStunned) {
            const ice = new THREE.Mesh(
              sharedGeo.icePrism,
              rivalFrozenTurns > 0 ? sharedMat.iceCrystal : sharedMat.stunCrystal,
            );
            ice.position.set(x, TILE_TOP_Y + 0.38, z);
            dynamicGroup.add(ice);
          }
        }

        // 3D Directional Threat Arrow hovering over next Crimson target cell
        const tele = teleByKey[k];
        if (tele) {
          const cone = new THREE.Mesh(
            sharedGeo.threatCone,
            tele.willClaimPairId ? sharedMat.crimsonSpire : sharedMat.threatAmber,
          );
          cone.position.set(x, TILE_TOP_Y + 0.22, z);
          if (tele.dir === 'right') cone.rotation.z = -Math.PI / 2;
          else if (tele.dir === 'left') cone.rotation.z = Math.PI / 2;
          else if (tele.dir === 'down') cone.rotation.x = Math.PI / 2;
          else cone.rotation.x = -Math.PI / 2;
          dynamicGroup.add(cone);
          ctx.pulseTargets.push(cone);
        }

        // Deadlock trapped-anchor amber warning halo
        if (blockedAnchorSet.has(k)) {
          const warnRing = new THREE.Mesh(sharedGeo.targetRing, sharedMat.threatAmber);
          warnRing.rotation.x = -Math.PI / 2;
          warnRing.position.set(x, TILE_TOP_Y + 0.04, z);
          dynamicGroup.add(warnRing);
        }

        // Active Tool valid targets (decluttered Bridge crossing vs dim open diamond)
        if (validTargets.has(k)) {
          if (activeTool === 'bridge' && bridgeClasses) {
            if (crossingSet.has(k)) {
              const tRing = new THREE.Mesh(sharedGeo.targetRing, sharedMat.brassGoldLit);
              tRing.rotation.x = -Math.PI / 2;
              tRing.position.set(x, TILE_TOP_Y + 0.05, z);
              dynamicGroup.add(tRing);
            } else if (openBridgeSet.has(k)) {
              const tick = new THREE.Mesh(sharedGeo.openTick, sharedMat.brassDim);
              tick.position.set(x + 0.28, TILE_TOP_Y + 0.03, z - 0.28);
              dynamicGroup.add(tick);
            }
          } else {
            const tRing = new THREE.Mesh(sharedGeo.targetRing, sharedMat.cyanBrass);
            tRing.rotation.x = -Math.PI / 2;
            tRing.position.set(x, TILE_TOP_Y + 0.05, z);
            dynamicGroup.add(tRing);
          }
        }
      }
    }

    // 2. Sculptural 3D Pair Endpoint Totems
    const lockedCount = Object.keys(lockedPaths).length;
    const isTier1Invite = lockedCount === 0 && !draft && (puz.progressionTier === 1 || !(puz.breaches?.length));
    const pairColorById = {};

    pairs.forEach((pair, pIdx) => {
      const hex = getPairColorHex(pair, pIdx);
      pairColorById[pair.pairId] = hex;
      const locked = Boolean(lockedPaths[pair.pairId]);
      const claimed = Boolean(claimedByRival[pair.pairId]);
      const isInvite = isTier1Invite && pIdx === 0;

      [pair.a, pair.b].forEach((pos) => {
        if (!pos) return;
        const { x, z } = gridCellToWorld(pos.r, pos.c, size, TILE_STEP);
        const totem = buildTotemGroup(THREE, pIdx, hex, locked, claimed, sharedGeo, sharedMat);
        totem.position.set(x, TILE_TOP_Y, z);
        dynamicGroup.add(totem);

        const spinPrism = totem.getObjectByName('spinPrism');
        if (spinPrism) ctx.spinningPrisms.push(spinPrism);
        const floatOrb = totem.getObjectByName('floatOrb');
        if (floatOrb) ctx.floatingOrbs.push(floatOrb);
        if (isInvite) {
          const inviteRing = new THREE.Mesh(sharedGeo.inviteRing, sharedMat.brassGoldLit);
          inviteRing.rotation.x = -Math.PI / 2;
          inviteRing.position.set(x, TILE_TOP_Y + 0.035, z);
          dynamicGroup.add(inviteRing);
          ctx.pulseTargets.push(inviteRing);
        }
      });
    });

    // 3. Recessed Glowing 3D Liquid-Light Canals (locked pipes + active draft)
    Object.entries(lockedPaths).forEach(([pairId, pts]) => {
      const hex = pairColorById[pairId] ?? PAIR_HEX_NUM[0];
      addCanalPath(THREE, dynamicGroup, pts, size, hex, bridges, false, sharedGeo, sharedMat);
    });
    if (draft && Array.isArray(draft.path) && draft.path.length > 0) {
      const hex = pairColorById[draft.pairId] ?? PAIR_HEX_NUM[0];
      addCanalPath(THREE, dynamicGroup, draft.path, size, hex, bridges, true, sharedGeo, sharedMat);
    }

    ctx.needsProjection = true;
  }, []);

  // Re-sync 3D scene whenever puzzle or FX props change
  useEffect(() => {
    rebuildSceneGeometry();
  }, [
    puzzle,
    previewTelegraph,
    lockedPulsePairId,
    toolImpact,
    crimsonSurge,
    blockedAnchorCells,
    blockedBumpCell,
    celebrateMastery,
    rebuildSceneGeometry,
  ]);

  useEffect(() => {
    if (sceneCtxRef.current) {
      sceneCtxRef.current.needsProjection = true;
    }
  }, [cameraQuarterTurn]);

  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    // Configure ThreeStageView's shared camera with crisp telephoto isometric FOV (25 deg)
    // so rendering, pointer raycasting, and 2D tile screen projection stay 100% locked together!
    const aspect = width > 0 && height > 0 ? width / height : 1;
    if (camera) {
      camera.fov = 25;
      camera.aspect = aspect;
      camera.near = 0.5;
      camera.far = 120;
      camera.updateProjectionMatrix?.();
    }

    // Coastal Rain + Warm Alabaster 3-Point Architectural Lighting
    const hemi = new THREE.HemisphereLight(0xf8f3ea, 0x5d7284, 1.12);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff6e5, 1.38);
    sun.position.set(-7.5, 14, 9.5);
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0x88b4cc, 0.5);
    rim.position.set(9, 6.5, -8.5);
    scene.add(rim);

    const lanternGlow = new THREE.PointLight(0xf2c249, 0.65, 16);
    lanternGlow.position.set(0, 2.8, 0);
    scene.add(lanternGlow);

    const rootGroup = new THREE.Group();
    const islandGroup = new THREE.Group();
    const dynamicGroup = new THREE.Group();
    rootGroup.add(islandGroup);
    rootGroup.add(dynamicGroup);
    scene.add(rootGroup);

    // Shared reusable geometries (disposed once on unmount - 0 per-frame GC!)
    const sharedGeo = {
      tilePlinth: new THREE.BoxGeometry(TILE_SIZE, 0.24, TILE_SIZE),
      unitBox: new THREE.BoxGeometry(1, 1, 1),
      wallBase: new THREE.BoxGeometry(0.84, 0.48, 0.84),
      wallTurret: new THREE.BoxGeometry(0.62, 0.24, 0.62),
      wallCap: new THREE.BoxGeometry(0.7, 0.08, 0.7),
      wallDoor: new THREE.BoxGeometry(0.28, 0.34, 0.04),
      archPier: new THREE.BoxGeometry(0.18, 0.68, 0.2),
      archLintel: new THREE.BoxGeometry(0.74, 0.14, 0.22),
      pedestal: new THREE.CylinderGeometry(0.32, 0.38, 0.12, 16),
      plinthRing: new THREE.RingGeometry(0.28, 0.38, 20),
      inviteRing: new THREE.RingGeometry(0.38, 0.47, 24),
      targetRing: new THREE.RingGeometry(0.34, 0.44, 20),
      openTick: new THREE.OctahedronGeometry(0.08, 0),
      lanternStem: new THREE.CylinderGeometry(0.045, 0.06, 0.44, 10),
      lanternCore: new THREE.BoxGeometry(0.22, 0.24, 0.22),
      lanternRoof: new THREE.ConeGeometry(0.2, 0.14, 4),
      crystalPrism: new THREE.OctahedronGeometry(0.24, 0),
      obeliskShaft: new THREE.CylinderGeometry(0.1, 0.2, 0.52, 4),
      obeliskCollar: new THREE.CylinderGeometry(0.13, 0.13, 0.06, 8),
      obeliskTip: new THREE.ConeGeometry(0.11, 0.18, 4),
      spireColumn: new THREE.CylinderGeometry(0.11, 0.17, 0.44, 8),
      moonstoneOrb: new THREE.SphereGeometry(0.16, 14, 14),
      sundialDisc: new THREE.CylinderGeometry(0.26, 0.26, 0.08, 16),
      sundialGnomon: new THREE.ConeGeometry(0.12, 0.28, 3),
      waxSealCap: new THREE.CylinderGeometry(0.26, 0.28, 0.14, 16),
      canalJoint: new THREE.CylinderGeometry(0.17, 0.17, 0.065, 14),
      canalJointCore: new THREE.CylinderGeometry(0.07, 0.07, 0.045, 12),
      bridgePier: new THREE.BoxGeometry(0.16, 0.32, 0.56),
      bridgeDeck: new THREE.BoxGeometry(0.92, 0.09, 0.54),
      bridgeRail: new THREE.BoxGeometry(0.92, 0.05, 0.05),
      breachPool: new THREE.CylinderGeometry(0.4, 0.42, 0.03, 18),
      breachSpire: new THREE.ConeGeometry(0.2, 0.68, 5),
      icePrism: new THREE.CylinderGeometry(0.42, 0.44, 0.72, 6),
      threatCone: new THREE.ConeGeometry(0.15, 0.34, 6),
      relayDisc: new THREE.CylinderGeometry(0.28, 0.3, 0.05, 18),
    };

    const sharedMat = {
      alabasterLit: new THREE.MeshStandardMaterial({ color: 0xefe8dc, roughness: 0.72, metalness: 0.04 }),
      alabasterBase: new THREE.MeshStandardMaterial({ color: 0xe2d8c7, roughness: 0.78, metalness: 0.04 }),
      alabasterMid: new THREE.MeshStandardMaterial({ color: 0xcfc4b2, roughness: 0.82, metalness: 0.04 }),
      alabasterShadow: new THREE.MeshStandardMaterial({ color: 0xa59a89, roughness: 0.86, metalness: 0.03 }),
      alabasterHover: new THREE.MeshStandardMaterial({ color: 0xfbf6ec, emissive: 0xf2c249, emissiveIntensity: 0.14, roughness: 0.6 }),
      slateRecess: new THREE.MeshStandardMaterial({ color: 0x394a5a, roughness: 0.85 }),
      obsidianCrimson: new THREE.MeshStandardMaterial({ color: 0x3f1b24, emissive: 0x6b1724, emissiveIntensity: 0.25, roughness: 0.35 }),
      bumpCrimson: new THREE.MeshStandardMaterial({ color: 0xc93b3b, emissive: 0xb22a2a, emissiveIntensity: 0.55, roughness: 0.45 }),
      obsidianPool: new THREE.MeshStandardMaterial({ color: 0x1e1318, roughness: 0.18, metalness: 0.2 }),
      crimsonSpire: new THREE.MeshStandardMaterial({ color: 0xb22a2a, emissive: 0xc93b3b, emissiveIntensity: 0.62, roughness: 0.32 }),
      crimsonWax: new THREE.MeshStandardMaterial({ color: 0xb22a2a, emissive: 0x7a1616, emissiveIntensity: 0.25, roughness: 0.42 }),
      bronze: new THREE.MeshStandardMaterial({ color: 0x6e5434, roughness: 0.42, metalness: 0.55 }),
      brassGold: new THREE.MeshStandardMaterial({ color: 0xd4a442, roughness: 0.32, metalness: 0.62 }),
      brassGoldLit: new THREE.MeshStandardMaterial({ color: 0xf2c249, emissive: 0xf2c249, emissiveIntensity: 0.72, roughness: 0.25, metalness: 0.45 }),
      brassDim: new THREE.MeshStandardMaterial({ color: 0xc89228, transparent: true, opacity: 0.48, roughness: 0.4 }),
      cyanBrass: new THREE.MeshStandardMaterial({ color: 0x44e2d9, emissive: 0x44e2d9, emissiveIntensity: 0.58, roughness: 0.26 }),
      liquidCore: new THREE.MeshStandardMaterial({ color: 0xfffcf2, emissive: 0xfff3cc, emissiveIntensity: 0.95, roughness: 0.1 }),
      threatAmber: new THREE.MeshStandardMaterial({ color: 0xf2c249, emissive: 0xe69524, emissiveIntensity: 0.68, roughness: 0.3 }),
      iceCrystal: new THREE.MeshStandardMaterial({ color: 0xbae6fd, emissive: 0x44e2d9, emissiveIntensity: 0.25, transparent: true, opacity: 0.52, roughness: 0.15 }),
      stunCrystal: new THREE.MeshStandardMaterial({ color: 0xddd6fe, emissive: 0x9b7eeb, emissiveIntensity: 0.32, transparent: true, opacity: 0.54, roughness: 0.18 }),
      shadowDisc: new THREE.MeshBasicMaterial({ color: 0x1e2b36, transparent: true, opacity: 0.22 }),
    };

    const sharedSet = new Set([...Object.values(sharedGeo), ...Object.values(sharedMat)]);

    sceneCtxRef.current = {
      THREE,
      scene,
      camera,
      rootGroup,
      islandGroup,
      dynamicGroup,
      sharedGeo,
      sharedMat,
      sharedSet,
      builtSize: 0,
      azimuth: quarterTurnToAzimuth(stateRef.current.cameraQuarterTurn),
      lastProjWidth: 0,
      lastProjHeight: 0,
      needsProjection: true,
      tileMeshes: new Map(),
      spinningPrisms: [],
      floatingOrbs: [],
      pulseTargets: [],
      breachSpires: [],
      lanternGlow,
    };

    rebuildSceneGeometry();

    return () => {
      disposeObjectSubtree(dynamicGroup, sharedSet);
      disposeObjectSubtree(islandGroup, sharedSet);
      sharedSet.forEach((res) => {
        try { res.dispose?.(); } catch (_e) { /* ignore */ }
      });
      sceneCtxRef.current = null;
    };
  }, [rebuildSceneGeometry]);

  const handleFrame = useCallback(({ camera: stageCamera, width, height, elapsed, delta, gyro }) => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const camera = stageCamera || ctx.camera;
    const { rootGroup } = ctx;
    if (!camera) return;
    const {
      puzzle: puz,
      cameraQuarterTurn: qTurn,
      reducedMotion: rm,
      celebrateMastery: winGlow,
      onProjectedCells: emitProjected,
    } = stateRef.current;

    const size = Math.max(1, Number(puz?.size || 5));
    const aspect = width > 0 && height > 0 ? width / height : 1;
    if (camera.isPerspectiveCamera && Math.abs((camera.aspect || 1) - aspect) > 0.005) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix?.();
      ctx.needsProjection = true;
    }

    // Smooth 90-degree orbital azimuth + gentle gyroscope +/-4 deg parallax
    const targetAz = quarterTurnToAzimuth(qTurn);
    const prevAz = ctx.azimuth;
    let diff = targetAz - ctx.azimuth;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    ctx.azimuth = rm ? targetAz : dampValue(ctx.azimuth, ctx.azimuth + diff, 8, delta);

    const gx = rm ? 0 : Math.max(-1, Math.min(1, gyro?.x || 0));
    const gy = rm ? 0 : Math.max(-1, Math.min(1, gyro?.y || 0));
    const azWithGyro = ctx.azimuth + gx * 0.07;
    const elev = 0.64 + gy * 0.04; // ~36.5 deg sculptural isometric elevation
    const baseDist = size <= 5 ? 22.8 : size === 6 ? 26.5 : 30.2;
    const aspectPad = aspect < 0.88 ? (0.88 / Math.max(0.45, aspect)) * 0.96 : 1;
    const dist = baseDist * aspectPad;

    camera.position.set(
      Math.cos(elev) * Math.cos(azWithGyro) * dist,
      Math.sin(elev) * dist,
      Math.cos(elev) * Math.sin(azWithGyro) * dist,
    );
    camera.lookAt(0, 0.15, 0);
    camera.updateMatrixWorld();

    // Subtle floating island bob + sculptural totem idle life
    if (!rm) {
      rootGroup.position.y = Math.sin(elapsed * 1.15) * 0.055;
      ctx.spinningPrisms.forEach((p) => { p.rotation.y = elapsed * 1.1; });
      ctx.floatingOrbs.forEach((o) => { o.position.y = 0.56 + Math.sin(elapsed * 2.2) * 0.04; });
      const pulseScale = 1 + Math.sin(elapsed * 3.1) * 0.08;
      ctx.pulseTargets.forEach((t) => { t.scale.set(pulseScale, pulseScale, pulseScale); });
      ctx.breachSpires.forEach((s) => {
        const sc = 1 + Math.sin(elapsed * 3.8) * 0.06;
        s.scale.set(sc, 1 + Math.sin(elapsed * 3.8) * 0.1, sc);
      });
    } else {
      rootGroup.position.y = 0;
    }

    ctx.lanternGlow.intensity = winGlow ? 1.45 : 0.68;

    // Project 2D screen coordinates for accessible overlays when layout or rotation settles
    const settled = Math.abs(ctx.azimuth - prevAz) < 0.004;
    const sizeChanged = Math.abs(width - ctx.lastProjWidth) > 2 || Math.abs(height - ctx.lastProjHeight) > 2;
    if (emitProjected && width > 0 && height > 0 && (ctx.needsProjection || sizeChanged) && settled) {
      ctx.needsProjection = false;
      ctx.lastProjWidth = width;
      ctx.lastProjHeight = height;
      const cellsMap = {};
      const cellPx = Math.max(30, Math.min(width, height) / (size * 1.55));
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          const { x, z } = gridCellToWorld(r, c, size, TILE_STEP);
          const proj = projectWorldToScreen({ x, y: TILE_TOP_Y, z }, camera, width, height);
          cellsMap[cellKey(r, c)] = { r, c, x: proj.x, y: proj.y, hitSize: cellPx };
        }
      }
      emitProjected(cellsMap);
    }
  }, []);

  const raycastToCell = useCallback((raycaster) => {
    const puz = stateRef.current.puzzle;
    const size = Math.max(1, Number(puz?.size || 5));
    const hit = intersectBoardPlane(raycaster, TILE_TOP_Y);
    if (!hit) return null;
    return worldPointToGridCell(hit.x, hit.z, size, TILE_STEP);
  }, []);

  const handlePointerDown = useCallback(({ x, y, raycaster }) => {
    const cell = raycastToCell(raycaster);
    pointerStateRef.current = {
      down: true,
      dragging: false,
      downX: x,
      downY: y,
      originCell: cell,
      lastCellKey: cell ? cellKey(cell.r, cell.c) : null,
    };
    if (cell && !stateRef.current.puzzle?.activeTool) {
      const info = getAnchorAt(stateRef.current.puzzle, cell.r, cell.c);
      if (info) stateRef.current.onInspectAnchor?.(info);
    }
  }, [raycastToCell]);

  const handlePointerMove = useCallback(({ x, y, raycaster }) => {
    const ps = pointerStateRef.current;
    if (!ps.down || stateRef.current.puzzle?.activeTool) return;
    const cell = raycastToCell(raycaster);
    if (!cell) return;
    const ck = cellKey(cell.r, cell.c);
    if (!ps.dragging) {
      if (Math.hypot(x - ps.downX, y - ps.downY) < 6) return;
      ps.dragging = true;
      const start = ps.originCell || cell;
      ps.lastCellKey = cellKey(start.r, start.c);
      stateRef.current.onStartDrag?.(start.r, start.c);
      if (ck === ps.lastCellKey) return;
    }
    if (ck === ps.lastCellKey) return;
    ps.lastCellKey = ck;
    stateRef.current.onDragEnter?.(cell.r, cell.c);
  }, [raycastToCell]);

  const handlePointerUp = useCallback(({ raycaster }) => {
    const ps = pointerStateRef.current;
    if (!ps.down) return;
    const wasDragging = ps.dragging;
    const origin = ps.originCell;
    pointerStateRef.current = {
      down: false,
      dragging: false,
      downX: 0,
      downY: 0,
      originCell: null,
      lastCellKey: null,
    };
    if (wasDragging) {
      stateRef.current.onEndDrag?.();
      return;
    }
    const cell = raycastToCell(raycaster) || origin;
    if (cell) {
      stateRef.current.onCellTap?.(cell.r, cell.c);
    }
  }, [raycastToCell]);

  return (
    <ThreeStageView
      testID="alabaster-undermap-3d"
      sceneName="under-map"
      style={[styles.stage, style]}
      reducedMotion={reducedMotion}
      enableGyro={!reducedMotion}
      onSetup={handleSetup}
      onFrame={handleFrame}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      fallback={fallback}
    />
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
});

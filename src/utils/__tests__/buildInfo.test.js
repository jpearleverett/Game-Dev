/**
 * Tests for src/utils/buildInfo.js:
 * - Strictly returns null on Web (zero build/version leak in web builds)
 * - Formats Android/iOS OTA, embedded (with & without updateId), local, and custom buildLabel badges
 */

jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });

import { DEFAULT_BUILD_TAG, getNativeBuildBadge } from '../buildInfo';

describe('utils/buildInfo', () => {
  it('always returns null on Web regardless of updates or extra buildLabel', () => {
    expect(
      getNativeBuildBadge({
        platform: 'web',
        updates: { updateId: '01a2bd80-ffff-4444-9999-111122223333', isEmbeddedLaunch: false },
        extra: { buildLabel: 'B99' },
      }),
    ).toBeNull();
    expect(getNativeBuildBadge({ platform: 'web' })).toBeNull();
  });

  it('formats Android OTA badge with 8-char short updateId', () => {
    expect(
      getNativeBuildBadge({
        platform: 'android',
        updates: { updateId: '01a2bd80-dead-beef-cafe-000011112222', isEmbeddedLaunch: false },
        extra: {},
      }),
    ).toBe(`BUILD ${DEFAULT_BUILD_TAG} · OTA 01a2bd80`);
  });

  it('formats Android/iOS embedded launch badges (with and without updateId)', () => {
    expect(
      getNativeBuildBadge({
        platform: 'android',
        updates: { updateId: 'abcdef12-3456-7890-abcd-ef1234567890', isEmbeddedLaunch: true },
        extra: {},
      }),
    ).toBe(`BUILD ${DEFAULT_BUILD_TAG} · EMBEDDED (abcdef12)`);

    expect(
      getNativeBuildBadge({
        platform: 'ios',
        updates: { updateId: null, isEmbeddedLaunch: true },
        extra: {},
      }),
    ).toBe(`BUILD ${DEFAULT_BUILD_TAG} · EMBEDDED`);
  });

  it('formats custom buildLabel and local fallback cleanly', () => {
    expect(
      getNativeBuildBadge({
        platform: 'android',
        updates: { updateId: '01a2bd80-9999', isEmbeddedLaunch: false },
        extra: { buildLabel: ' B20-RC1 ' },
      }),
    ).toBe('BUILD B20-RC1 · OTA 01a2bd80');

    expect(
      getNativeBuildBadge({
        platform: 'android',
        updates: null,
        extra: { buildLabel: '' },
      }),
    ).toBe(`BUILD ${DEFAULT_BUILD_TAG} · LOCAL`);
  });
});

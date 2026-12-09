import { describe, expect, it } from '@jest/globals';

import {
  BREAKPOINT_WIDE,
  CONTENT_MAX_WIDE,
  SHEET_MAX_WIDE,
  getResponsiveLayout,
} from './layout';

/** Every width the grid was designed against: phones, the breakpoint, tablets, desktop. */
const PHONES = [320, 360, 375, 767];
const WIDE = [768, 1024, 1440];

describe('getResponsiveLayout', () => {
  it('keeps the shared grid constants in one place', () => {
    expect(BREAKPOINT_WIDE).toBe(768);
    expect(CONTENT_MAX_WIDE).toBe(760);
    expect(SHEET_MAX_WIDE).toBe(560);
  });

  it('treats every width below the breakpoint as a phone', () => {
    for (const width of PHONES) {
      const layout = getResponsiveLayout(width);
      expect(layout.isWide).toBe(false);
      expect(layout.gutter).toBe(16);
      expect(layout.sheetMaxHeight).toBe('92%');
      // The reading column cannot be wider than the window itself.
      expect(layout.screen).toMatchObject({ width: '100%', maxWidth: CONTENT_MAX_WIDE, alignSelf: 'center' });
      expect(layout.sheet).toEqual({ width: '100%' });
    }
  });

  it('switches to the wide grid exactly at the breakpoint', () => {
    for (const width of WIDE) {
      const layout = getResponsiveLayout(width);
      expect(layout.isWide).toBe(true);
      expect(layout.gutter).toBe(24);
      expect(layout.sheetMaxHeight).toBe('86%');
      expect(layout.sheet).toEqual({ width: '100%', maxWidth: SHEET_MAX_WIDE, alignSelf: 'center' });
    }
    expect(getResponsiveLayout(BREAKPOINT_WIDE - 1).isWide).toBe(false);
    expect(getResponsiveLayout(BREAKPOINT_WIDE).isWide).toBe(true);
  });

  it('always exposes the shared column and sheet caps', () => {
    for (const width of [...PHONES, ...WIDE]) {
      const layout = getResponsiveLayout(width);
      expect(layout.contentMaxWidth).toBe(CONTENT_MAX_WIDE);
      expect(layout.sheetMaxWidth).toBe(SHEET_MAX_WIDE);
    }
  });

  it('measures the free space around the centred column', () => {
    for (const width of [...PHONES, ...WIDE]) {
      expect(getResponsiveLayout(width).columnInset).toBe(Math.max(0, (width - CONTENT_MAX_WIDE) / 2));
    }
    expect(getResponsiveLayout(375).columnInset).toBe(0);
    expect(getResponsiveLayout(1024).columnInset).toBe((1024 - CONTENT_MAX_WIDE) / 2);
    expect(getResponsiveLayout(1440).columnInset).toBe((1440 - CONTENT_MAX_WIDE) / 2);
  });

  it('is pure: the same width always resolves to the same layout', () => {
    expect(getResponsiveLayout(1440)).toEqual(getResponsiveLayout(1440));
    expect(getResponsiveLayout(320)).not.toEqual(getResponsiveLayout(768));
  });
});

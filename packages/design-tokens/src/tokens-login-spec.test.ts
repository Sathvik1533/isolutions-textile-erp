/**
 * Token checks for the login screen spec (T03P). Source of truth: docs/DESIGN-SYSTEM.md, "Login screen spec".
 * Read through loose records so this file type-checks before the new tokens exist; failures are runtime.
 */
import * as tokenExports from './index';
import { contrastRatio, darkPalette, layout, lightPalette } from './tokens';

const exported = tokenExports as Record<string, unknown>;
const layoutValues = layout as Record<string, unknown>;

describe('login spec tokens', () => {
  it('holds the wordmark in one brand constant: iSolutions.aiii', () => {
    const brand = exported.brand as { name?: string } | undefined;
    expect(brand?.name).toBe('iSolutions.aiii');
  });

  it('sets field and button height to 56 dp and icons to 20 dp', () => {
    expect(layoutValues.inputHeight).toBe(56);
    expect(layoutValues.buttonHeight).toBe(56);
    expect(layoutValues.iconSizeMd).toBe(20);
  });

  it('defines the logo slot: 56 dp high, up to 200 dp wide', () => {
    expect(layoutValues.logoSlotHeight).toBe(56);
    expect(layoutValues.logoSlotMaxWidth).toBe(200);
  });

  it('CONTROL: keeps the form column at or below 480 dp', () => {
    expect(Number(layoutValues.maxFormWidth)).toBeLessThanOrEqual(480);
  });

  describe.each([
    ['light', lightPalette],
    ['dark', darkPalette],
  ] as const)('%s palette contrast', (_name, palette) => {
    it('error text (danger) reads at 4.5:1 or better on surface and background', () => {
      expect(contrastRatio(palette.danger, palette.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.danger, palette.bg)).toBeGreaterThanOrEqual(4.5);
    });

    it('muted text reads at 4.5:1 or better on background and surface', () => {
      expect(contrastRatio(palette.textMuted, palette.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(palette.textMuted, palette.surface)).toBeGreaterThanOrEqual(4.5);
    });

    it('the focus outline and focus border are visible at 3:1 or better (WCAG 1.4.11)', () => {
      expect(contrastRatio(palette.borderFocus, palette.surface)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(palette.focusRing, palette.bg)).toBeGreaterThanOrEqual(3);
    });

    it('the primary button label reads at 4.5:1 or better', () => {
      expect(contrastRatio(palette.onPrimary, palette.primary)).toBeGreaterThanOrEqual(4.5);
    });
  });

  it('uses the O06 palette Sathvik specified, light and dark', () => {
    const light = lightPalette as unknown as Record<string, string>;
    const dark = darkPalette as unknown as Record<string, string>;
    expect(light.bg).toBe('#F8F9FA');
    expect(light.surface).toBe('#FFFFFF');
    expect(light.border).toBe('#E2E8F0');
    expect(light.text).toBe('#0F172A');
    expect(light.textMuted).toBe('#475569');
    expect(light.primary).toBe('#0F172A');
    expect(light.onPrimary).toBe('#FFFFFF');
    expect(light.accent).toBe('#2563EB');
    expect(dark.bg).toBe('#0B0F17');
    expect(dark.surface).toBe('#131926');
    expect(dark.text).toBe('#F8FAFC');
    expect(dark.textMuted).toBe('#94A3B8');
    expect(dark.primary).toBe('#F8FAFC');
    expect(dark.onPrimary).toBe('#0B0F17');
    expect(dark.accent).toBe('#38BDF8');
  });

  it('accent is readable at 4.5:1 or better on its own surface (links and active icons)', () => {
    const light = lightPalette as unknown as Record<string, string>;
    const dark = darkPalette as unknown as Record<string, string>;
    expect(contrastRatio(light.accent ?? '#000000', lightPalette.surface)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(dark.accent ?? '#000000', darkPalette.surface)).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it('NEGATIVE CONTROL: a pair below the floor is detected', () => {
    expect(contrastRatio('#777777', '#888888')).toBeLessThan(3);
  });

  it.todo(
    'DECISION NEEDED: the unfocused field border (light #E2E8F0 on #FFFFFF is about 1.2:1, dark about 1.3:1) is below the 3:1 WCAG 1.4.11 line for component boundaries. The reference look uses very soft outlines. Sathvik and Mama to choose: stronger border, or accept and rely on the label, fill and focus state.',
  );
});

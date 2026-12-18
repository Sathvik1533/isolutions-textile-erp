/**
 * Login polish hygiene checks (T03P). Source of truth: docs/DESIGN-SYSTEM.md, "Login screen spec".
 * Static checks over source files: no hard-coded colours, no banned effect libraries, one wordmark
 * spelling, and the approved dependency set. Each rule has a visible failing control.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..');

const BANNED_IMPORTS = /from\s+['"](expo-blur|expo-linear-gradient|framer-motion)['"]/;
const ANIMATED_FROM_RN = /import\s*\{[^}]*\bAnimated\b[^}]*\}\s*from\s*['"]react-native['"]/;
const HEX_COLOUR = /#[0-9a-fA-F]{3,8}\b/;
const RGB_FUNCTION = /\brgba?\(/;

export function violationsIn(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const found: string[] = [];
  if (HEX_COLOUR.test(code)) {
    found.push('hard-coded hex colour');
  }
  if (RGB_FUNCTION.test(code)) {
    found.push('hard-coded rgb()/rgba() colour');
  }
  if (BANNED_IMPORTS.test(code)) {
    found.push('banned effect library import');
  }
  if (ANIMATED_FROM_RN.test(code)) {
    found.push('react-native Animated (use react-native-reanimated)');
  }
  return found;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      return sourceFiles(full);
    }
    return /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe('login hygiene (static checks)', () => {
  describe('the scanner itself (negative controls)', () => {
    it('flags a hard-coded hex colour', () => {
      expect(violationsIn("const c = '#FF00AA';")).toContain('hard-coded hex colour');
    });
    it('flags an rgba() colour', () => {
      expect(violationsIn("const c = 'rgba(0,0,0,0.5)';")).toContain(
        'hard-coded rgb()/rgba() colour',
      );
    });
    it('flags expo-blur, expo-linear-gradient and framer-motion imports', () => {
      for (const lib of ['expo-blur', 'expo-linear-gradient', 'framer-motion']) {
        expect(violationsIn(`import X from '${lib}';`)).toContain('banned effect library import');
      }
    });
    it('flags Animated imported from react-native', () => {
      expect(violationsIn("import { Animated, View } from 'react-native';")).toHaveLength(1);
    });
    it('CONTROL: clean code and commented-out colours pass', () => {
      expect(violationsIn('// #FF00AA\nconst c = palette.text; /* rgba(0,0,0,1) */')).toEqual([]);
    });
  });

  describe('real source', () => {
    const screens = [
      ...sourceFiles(join(ROOT, 'app')),
      ...sourceFiles(join(ROOT, 'src', 'components')),
    ];

    it('scans a non-empty set of screen and component files', () => {
      expect(screens.length).toBeGreaterThan(3);
    });

    it('has no hard-coded colours, banned effect libraries or react-native Animated in screens and components', () => {
      const report = screens
        .map((file) => ({ file, found: violationsIn(readFileSync(file, 'utf8')) }))
        .filter((entry) => entry.found.length > 0)
        .map((entry) => `${entry.file.replace(ROOT, '')}: ${entry.found.join(', ')}`);
      expect(report).toEqual([]);
    });

    it('uses one wordmark spelling, iSolutions.aiii, and never the older I solutions.Aiii', () => {
      const offenders = [
        ...sourceFiles(join(ROOT, 'app')),
        ...sourceFiles(join(ROOT, 'src')),
      ].filter((file) => readFileSync(file, 'utf8').includes('I solutions.Aiii'));
      expect(offenders.map((file) => file.replace(ROOT, ''))).toEqual([]);
    });
  });

  describe('approved dependencies (DECISIONS #56)', () => {
    const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      dependencies: Record<string, string>;
    };

    it('pins expo-haptics at the Expo SDK 58 managed version', () => {
      expect(manifest.dependencies['expo-haptics']).toBe('~58.0.8');
    });

    it('CONTROL: keeps expo-blur and expo-linear-gradient out for Android performance', () => {
      expect(manifest.dependencies['expo-blur']).toBeUndefined();
      expect(manifest.dependencies['expo-linear-gradient']).toBeUndefined();
    });
  });
});

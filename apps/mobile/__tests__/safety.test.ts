import fs from 'node:fs';
import path from 'node:path';

const FORBIDDEN_STRINGS = [
  'Create Account',
  'Sign in with Google',
  'Sign in with Apple',
  'Remember me',
  'Sing in',
  'Auto market',
  'Enter your email',
] as const;

const FORBIDDEN_NETWORK_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  { name: 'fetch(', regex: /\bfetch\s*\(/ },
  { name: 'axios', regex: /\baxios\b/ },
  { name: 'XMLHttpRequest', regex: /\bXMLHttpRequest\b/ },
];

const HARDCODED_STYLE_PATTERNS: readonly { readonly name: string; readonly regex: RegExp }[] = [
  { name: 'hex color', regex: /#[0-9a-fA-F]{3,8}\b/g },
  { name: 'rgb/rgba color', regex: /\brgba?\s*\(/g },
  { name: 'numeric fontSize', regex: /\bfontSize\s*:\s*\d+/g },
  { name: 'numeric borderRadius', regex: /\bborderRadius\s*:\s*\d+/g },
  {
    name: 'numeric spacing literal',
    regex:
      /\b(?:padding|paddingHorizontal|paddingVertical|paddingTop|paddingBottom|paddingLeft|paddingRight|margin|marginHorizontal|marginVertical|marginTop|marginBottom|marginLeft|marginRight|gap)\s*:\s*[1-9]\d*/g,
  },
];

export function scanSourceForSafetyViolations(source: string, label: string): string[] {
  const violations: string[] = [];

  for (const pattern of HARDCODED_STYLE_PATTERNS) {
    const matches = source.match(pattern.regex);
    if (matches) {
      violations.push(`${label}: hard-coded ${pattern.name} (${matches.join(', ')})`);
    }
  }

  for (const forbidden of FORBIDDEN_STRINGS) {
    if (source.toLowerCase().includes(forbidden.toLowerCase())) {
      violations.push(`${label}: forbidden UI string "${forbidden}"`);
    }
  }

  for (const net of FORBIDDEN_NETWORK_PATTERNS) {
    if (net.regex.test(source)) {
      violations.push(`${label}: forbidden network symbol "${net.name}"`);
    }
  }

  return violations;
}

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(fullPath));
    } else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
      files.push(fullPath);
    }
  }
  return files;
}

describe('T04 mobile safety, auth boundary, and token enforcement scanner', () => {
  const mobileRoot = path.resolve(__dirname, '..');
  const scanRoots = [
    path.join(mobileRoot, 'app'),
    path.join(mobileRoot, 'src', 'components'),
    path.join(mobileRoot, 'src', 'theme'),
  ];

  it('finds zero hard-coded style tokens, forbidden strings, or network calls in app/ and src/components|theme', () => {
    const files = scanRoots.flatMap((dir) => collectTsFiles(dir));
    expect(files.length).toBeGreaterThanOrEqual(8);

    const allViolations = files.flatMap((file) => {
      const content = fs.readFileSync(file, 'utf8');
      return scanSourceForSafetyViolations(content, path.relative(mobileRoot, file));
    });

    expect(allViolations).toEqual([]);
  });

  it('removes previewMode.ts and keeps AsyncStorage/previewMode/axios/XHR out of src/auth/', () => {
    expect(fs.existsSync(path.join(mobileRoot, 'src', 'auth', 'previewMode.ts'))).toBe(false);

    const authFiles = collectTsFiles(path.join(mobileRoot, 'src', 'auth'));
    expect(authFiles.length).toBeGreaterThanOrEqual(4);
    for (const file of authFiles) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\bAsyncStorage\b/);
      expect(content).not.toMatch(/\bpreviewMode\b/);
      expect(content).not.toMatch(/\bisPreviewBuild\b/);
      expect(content).not.toMatch(/\baxios\b/);
      expect(content).not.toMatch(/\bXMLHttpRequest\b/);
    }
  });

  it('negative safety test: fails on hard-coded hex/rgb/fontSize/borderRadius/spacing fixtures', () => {
    const badStyleSource = `
      const bad = {
        color: '#112233',
        backgroundColor: 'rgba(0, 0, 0, 0.5)',
        fontSize: 18,
        borderRadius: 16,
        paddingHorizontal: 20,
      };
    `;
    const violations = scanSourceForSafetyViolations(badStyleSource, 'bad-style-fixture.tsx');
    expect(violations).toEqual([
      'bad-style-fixture.tsx: hard-coded hex color (#112233)',
      'bad-style-fixture.tsx: hard-coded rgb/rgba color (rgba()',
      'bad-style-fixture.tsx: hard-coded numeric fontSize (fontSize: 18)',
      'bad-style-fixture.tsx: hard-coded numeric borderRadius (borderRadius: 16)',
      'bad-style-fixture.tsx: hard-coded numeric spacing literal (paddingHorizontal: 20)',
    ]);
  });

  it('negative safety test: fails on forbidden reference strings and network calls', () => {
    const badContentSource = `
      export function BadScreen() {
        fetch('https://example.com/login');
        return ['Create Account', 'Sign in with Google', 'Sign in with Apple', 'Remember me', 'Sing in', 'Auto market', 'Enter your email'];
      }
    `;
    const violations = scanSourceForSafetyViolations(badContentSource, 'bad-content-fixture.tsx');
    expect(violations).toContain('bad-content-fixture.tsx: forbidden UI string "Create Account"');
    expect(violations).toContain(
      'bad-content-fixture.tsx: forbidden UI string "Sign in with Google"',
    );
    expect(violations).toContain(
      'bad-content-fixture.tsx: forbidden UI string "Sign in with Apple"',
    );
    expect(violations).toContain('bad-content-fixture.tsx: forbidden UI string "Remember me"');
    expect(violations).toContain('bad-content-fixture.tsx: forbidden UI string "Sing in"');
    expect(violations).toContain('bad-content-fixture.tsx: forbidden UI string "Auto market"');
    expect(violations).toContain('bad-content-fixture.tsx: forbidden UI string "Enter your email"');
    expect(violations).toContain('bad-content-fixture.tsx: forbidden network symbol "fetch("');

    const axiosViolations = scanSourceForSafetyViolations(
      "import axios from 'axios'; new XMLHttpRequest();",
      'bad-net.ts',
    );
    expect(axiosViolations).toContain('bad-net.ts: forbidden network symbol "axios"');
    expect(axiosViolations).toContain('bad-net.ts: forbidden network symbol "XMLHttpRequest"');
  });
});

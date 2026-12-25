/**
 * T1 (M2, M9): "No create, edit or change action may exist on any screen."
 * Three tripwires over the real source, each also tested on made-up bad examples so a broken
 * scanner cannot pass by finding nothing.
 */
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';

const APP_ROOT = join(__dirname, '..');
const SKIPPED_DIRS = new Set(['node_modules', '.expo', 'coverage']);

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      if (!SKIPPED_DIRS.has(name)) out.push(...listSourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

const rel = (file: string): string => relative(APP_ROOT, file).split('\\').join('/');
const read = (file: string): string => readFileSync(file, 'utf8');
const appFiles = (): string[] => listSourceFiles(join(APP_ROOT, 'app'));
const srcFiles = (): string[] => listSourceFiles(join(APP_ROOT, 'src'));
const componentFiles = (): string[] => listSourceFiles(join(APP_ROOT, 'src', 'components'));

/** Direct calls to the global fetch. The funnel in apiClient.ts is the only allowed one. */
export function countDirectFetchCalls(source: string): number {
  return (source.match(/(^|[^\w.$])fetch\s*\(/g) ?? []).length;
}

/** Files that take typed input from the user. */
export function usesTextInput(source: string): boolean {
  return /\bTextInput\b|<TextField\b/.test(source);
}

const WRITE_WORDS =
  /\b(create|edit|delete|remove|save|submit|approve|smart entry|enter data|add new|new entry)\b/i;

/** Words a user can read: label-like attributes and the text between JSX tags. */
export function findWriteWordsInUserText(source: string): string[] {
  const texts: string[] = [];
  const attribute =
    /\b(?:label|title|message|placeholder|accessibilityLabel|accessibilityHint|actionLabel|description)=(?:"([^"]*)"|\{\s*[`']([^`']*)[`']\s*\})/g;
  for (const match of source.matchAll(attribute)) texts.push(match[1] ?? match[2] ?? '');
  for (const match of source.matchAll(/>([^<>{}]*\S[^<>{}]*)</g)) texts.push(match[1] ?? '');
  return texts.map((t) => t.trim().replace(/\s+/g, ' ')).filter((t) => WRITE_WORDS.test(t));
}

const APPROVED_TEXT_INPUT_FILES = [
  'app/index.tsx', // sign-in
  'app/org-setup.tsx', // workspace code, stored on the device
  'src/components/ReportFilterRows.tsx', // report filters (a read query)
  'src/components/TextField.tsx', // the shared field
];

describe('scanners find what they should (made-up examples)', () => {
  it('counts direct fetch calls, and ignores look-alikes', () => {
    expect(countDirectFetchCalls("await fetch('/x', { method: 'POST' });")).toBe(1);
    expect(countDirectFetchCalls('const r = fetch (url);')).toBe(1);
    expect(countDirectFetchCalls('fetch(a); fetch(b);')).toBe(2);
    expect(
      countDirectFetchCalls('contextAwareFetch(path); store.fetch(1); refetch(); $fetch(1);'),
    ).toBe(0);
    expect(countDirectFetchCalls('resilientFetch(path)')).toBe(0);
  });

  it('detects text inputs', () => {
    expect(usesTextInput('<TextInput value={a} />')).toBe(true);
    expect(usesTextInput('<TextField label="Code" />')).toBe(true);
    expect(usesTextInput('<Text>Hello</Text>')).toBe(false);
  });

  it('flags write words in labels and in text, and ignores other words', () => {
    expect(findWriteWordsInUserText('<Button label="Create invoice" />')).toEqual([
      'Create invoice',
    ]);
    expect(findWriteWordsInUserText('<Text>Edit stock</Text>')).toEqual(['Edit stock']);
    expect(
      findWriteWordsInUserText('<Text>\n  Smart Entry staging\n  arrives later.\n</Text>'),
    ).toEqual(['Smart Entry staging arrives later.']);
    expect(findWriteWordsInUserText('<X accessibilityLabel={`Delete ${name}`} />')).toEqual([
      'Delete ${name}',
    ]);
    expect(
      findWriteWordsInUserText('<Button label="Refresh" /><Text>View Sales report</Text>'),
    ).toEqual([]);
  });
});

describe('the real source follows the read-only rule', () => {
  it('no file calls fetch directly except the request funnel in apiClient.ts', () => {
    const offenders = [...srcFiles(), ...appFiles()]
      .filter((f) => rel(f) !== 'src/auth/apiClient.ts')
      .filter((f) => countDirectFetchCalls(read(f)) > 0)
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it('typed input exists only in the approved files', () => {
    const users = [...srcFiles(), ...appFiles()]
      .filter((f) => usesTextInput(read(f)))
      .map(rel)
      .sort();
    expect(users).toEqual([...APPROVED_TEXT_INPUT_FILES].sort());
  });

  it('no screen or component shows a create, edit, delete, save or entry word', () => {
    const hits = [...appFiles(), ...componentFiles()].flatMap((f) =>
      findWriteWordsInUserText(read(f)).map((text) => `${rel(f)}: ${text}`),
    );
    expect(hits).toEqual([]);
  });
});

import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

// Express 4 never looks at the promise an async middleware or handler returns (ADR 0084). When one throws, nothing
// calls next(err): the request hangs, or the rejection reaches startup.ts, which stops the process — the whole school's
// API, the public forms and the door readers go down. One request did exactly that (PATCH /api/settings/constructor).
// So every async gate is built with asyncMiddleware(...) and every async handler with asyncHandler(...); only
// authMiddleware and readerOrStaffMiddleware catch their own errors (try / catch → next(err)). This reads the source.

const SRC = join(__dirname, '..', '..');
const MIDDLEWARES = join(SRC, 'middlewares');
const ROUTES = join(SRC, 'routes');
const CONTROLLERS = join(SRC, 'controllers');
/** Middlewares that catch their own errors and pass them to next (ADR 0084). */
const CATCH_THEIR_OWN = ['authMiddleware', 'readerOrStaffMiddleware'];

interface AsyncFn { file: string; line: number; name: string | null; params: string[]; wrappedIn: string | null }

/** The top-level parameters of a list, split at commas outside brackets. */
function splitParams(list: string): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of list) {
    if ('(<[{'.includes(ch)) depth++;
    if (')>]}'.includes(ch)) depth--;
    if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out.map(p => p.split(':')[0].trim());
}

/** Every async function (declared or arrow) in a file, with its parameters and the call it's passed straight into. */
function asyncFunctions(path: string, file: string): AsyncFn[] {
  const text = readFileSync(path, 'utf8');
  const found: AsyncFn[] = [];
  const re = /\basync\s+(?:function\s*(\w+)?\s*)?\(/g;
  for (let m; (m = re.exec(text));) {
    // The parameter list: from the "(" to its matching ")".
    let depth = 1, i = re.lastIndex;
    for (; i < text.length && depth > 0; i++) { if (text[i] === '(') depth++; if (text[i] === ')') depth--; }
    const params = splitParams(text.slice(re.lastIndex, i - 1));
    const before = text.slice(0, m.index).trimEnd();
    const wrappedIn = before.match(/\b(asyncMiddleware|asyncHandler)\($/)?.[1] ?? null;
    found.push({ file, line: text.slice(0, m.index).split('\n').length, name: m[1] ?? null, params, wrappedIn });
  }
  return found;
}

/** The code with comments and the insides of strings blanked (kept the same length, so line numbers still hold). */
function withoutCommentsAndStrings(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, m => m.replace(/[^\n]/g, ' '));
}

const tsFiles = (dir: string) => readdirSync(dir).filter(f => f.endsWith('.ts')).map(f => ({ path: join(dir, f), file: f }));
const where = (f: AsyncFn) => `${f.file}:${f.line}${f.name ? ` (${f.name})` : ''}`;
/** A middleware's signature: (req, res, next). */
const isMiddleware = (f: AsyncFn) => f.params.length === 3 && /next/i.test(f.params[2]);

describe('Async gates — a failure answers 500, never stops the server (ADR 0084)', () => {
  it('builds every async (req, res, next) middleware in src/middlewares with asyncMiddleware — only authMiddleware and readerOrStaffMiddleware catch their own', () => {
    const gates = tsFiles(MIDDLEWARES).flatMap(({ path, file }) => asyncFunctions(path, file)).filter(isMiddleware);
    const unwrapped = gates.filter(g => g.wrappedIn !== 'asyncMiddleware' && !CATCH_THEIR_OWN.includes(g.name ?? ''));
    expect(unwrapped.map(where)).toEqual([]);
    // The scan really finds them: the 19 gates of ADR 0084, and the two that catch their own.
    expect(gates.filter(g => g.wrappedIn === 'asyncMiddleware').length).toBeGreaterThanOrEqual(19);
    expect(gates.filter(g => CATCH_THEIR_OWN.includes(g.name ?? '')).map(g => g.name).sort()).toEqual([...CATCH_THEIR_OWN].sort());
  });

  it('lets authMiddleware and readerOrStaffMiddleware off only because each passes its own errors to next', () => {
    for (const { file, name } of [{ file: 'auth.middleware.ts', name: 'authMiddleware' }, { file: 'reader.middleware.ts', name: 'readerOrStaffMiddleware' }]) {
      const text = readFileSync(join(MIDDLEWARES, file), 'utf8');
      const start = text.indexOf(`export async function ${name}(`);
      expect(start, name).toBeGreaterThan(-1);
      // Its body, up to the next top-level declaration.
      const rest = text.slice(start + 1);
      const end = rest.search(/\n(?:export |async function |function |const )/);
      const body = end === -1 ? rest : rest.slice(0, end);
      expect(body, name).toMatch(/\btry\s*\{/);
      expect(body, name).toMatch(/catch\s*\(\s*(\w+)\s*\)\s*\{[\s\S]*?\bnext\(\s*\1\s*\)/);
    }
  });

  it('passes every async handler in the route files and app.ts — written in place or a controller passed by name — through asyncHandler or asyncMiddleware', () => {
    const files = [...tsFiles(ROUTES), { path: join(SRC, 'app.ts'), file: 'app.ts' }];
    // Written in place: an async function taking (req, …).
    const inline = files.flatMap(({ path, file }) => asyncFunctions(path, file)).filter(f => /^_?req$/.test(f.params[0] ?? ''));
    // Passed by name: every use of an async controller, read with comments and strings blanked out.
    const asyncControllers = new Set(tsFiles(CONTROLLERS).flatMap(({ path }) =>
      [...readFileSync(path, 'utf8').matchAll(/export\s+(?:async\s+function\s+(\w+)|const\s+(\w+)\s*=\s*async\b)/g)].map(m => m[1] ?? m[2])));
    const byName: { at: string; wrapped: boolean }[] = [];
    for (const { path, file } of files) {
      const code = withoutCommentsAndStrings(readFileSync(path, 'utf8'));
      const names = [...readFileSync(path, 'utf8').matchAll(/import\s*\{([^}]*)\}\s*from\s*'\.\.?\/controllers\/[^']+'/g)]
        .flatMap(m => m[1].split(',').map(n => n.trim().split(/\s+as\s+/).pop()!.replace(/^type\s+/, '')))
        .filter(n => asyncControllers.has(n));
      // The import lists blanked too (same length), so only real uses are left.
      const body = code.replace(/\bimport\s*\{[^}]*\}/g, m => m.replace(/[^\n]/g, ' '));
      for (const name of new Set(names)) {
        for (const m of body.matchAll(new RegExp(`\\b${name}\\b`, 'g'))) {
          byName.push({ at: `${file}:${body.slice(0, m.index).split('\n').length} (${name})`, wrapped: /\b(?:asyncHandler|asyncMiddleware)\(\s*$/.test(body.slice(0, m.index)) });
        }
      }
    }
    expect(inline.filter(h => !h.wrappedIn).map(where)).toEqual([]);
    expect(byName.filter(u => !u.wrapped).map(u => u.at)).toEqual([]);
    // The scan really reads them: every route file, and the ~535 controllers the routes pass (ADR 0084).
    expect(files.length).toBeGreaterThan(50);
    expect(byName.length).toBeGreaterThan(500);
  });
});

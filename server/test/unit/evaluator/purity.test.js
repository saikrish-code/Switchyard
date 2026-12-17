import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// ADR 001: server/src/evaluator is pure. ESLint enforces the same rule at lint time; this test
// fails the test run too, so a violation cannot be merged by skipping lint.

const EVALUATOR_DIR = fileURLToPath(new URL('../../../src/evaluator/', import.meta.url));

/** Removes comments so a sentence like "no express here" is not mistaken for an import. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
}

/** Every module specifier a file pulls in: static, re-export, dynamic import() and require(). */
function findImports(source) {
  const code = stripComments(source);
  const patterns = [
    /\bimport\s+(?:[^'"()]*?\s+from\s+)?['"]([^'"]+)['"]/g, // import x from 'a'; import 'a'
    /\bexport\s+[^'"()]*?\s+from\s+['"]([^'"]+)['"]/g, // export { x } from 'a'
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // import('a')
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g, // require('a')
  ];
  return patterns.flatMap((pattern) => [...code.matchAll(pattern)].map((match) => match[1]));
}

/** Globals that would make a result depend on time, randomness, the environment or the outside world. */
const IMPURE_GLOBALS = [
  [/\bMath\.random\b/, 'Math.random'],
  [/\bDate\b/, 'Date'],
  [/\bperformance\b/, 'performance'],
  [/\bprocess\b/, 'process'],
  [/\bconsole\b/, 'console'],
  [/\bfetch\b/, 'fetch'],
  [/\b(?:setTimeout|setInterval|setImmediate|queueMicrotask)\b/, 'timers'],
  [/\bglobalThis\b/, 'globalThis'],
  [/\brequire\b/, 'require'],
];

function findImpureGlobals(source) {
  const code = stripComments(source);
  return IMPURE_GLOBALS.filter(([pattern]) => pattern.test(code)).map(([, name]) => name);
}

const files = readdirSync(EVALUATOR_DIR).filter((name) => name.endsWith('.js'));

describe('the import scanner itself', () => {
  it.each([
    ["import express from 'express';", ['express']],
    ['import mongoose from "mongoose";', ['mongoose']],
    ["import { a, b } from 'mongoose';", ['mongoose']],
    ["import * as fs from 'node:fs';", ['node:fs']],
    ["import fs, { readFile } from 'node:fs';", ['node:fs']],
    ["import 'dotenv/config';", ['dotenv/config']],
    ["import {\n  a,\n  b,\n} from 'express';", ['express']],
    ["export { x } from '../lib/appError.js';", ['../lib/appError.js']],
    ["export * from 'mongoose';", ['mongoose']],
    ["const m = await import('mongoose');", ['mongoose']],
    ["const e = require('express');", ['express']],
    ["import { a } from './a.js';\nimport { b } from './b.js';", ['./a.js', './b.js']],
  ])('finds the imports in %j', (source, expected) => {
    expect(findImports(source).sort()).toEqual([...expected].sort());
  });

  it.each([
    ["// import express from 'express';"],
    ["/* import mongoose from 'mongoose'; */"],
    ['/**\n * Never import express here.\n */\nconst a = 1;'],
    ['const text = "we do not import anything";'],
  ])('ignores comments and prose in %j', (source) => {
    expect(findImports(source)).toEqual([]);
  });

  it('flags impure globals and ignores them in comments', () => {
    expect(
      findImpureGlobals('const t = Date.now(); Math.random(); process.env.X; console.log(1);'),
    ).toEqual(['Math.random', 'Date', 'process', 'console']);
    expect(findImpureGlobals('// uses Date and process\nconst a = 1;')).toEqual([]);
  });
});

describe('server/src/evaluator is pure (ADR 001)', () => {
  it('contains the modules the SPEC asks for, so the checks below are not vacuous', () => {
    expect(files).toEqual(
      expect.arrayContaining(['bucketing.js', 'evaluate.js', 'operators.js', 'reasons.js']),
    );
  });

  describe.each(files)('%s', (file) => {
    const source = readFileSync(join(EVALUATOR_DIR, file), 'utf8');
    const imports = findImports(source);

    it('does not import express or mongoose', () => {
      const forbidden = imports.filter((specifier) =>
        /^(express|mongoose|mongodb)(\/|$)/.test(specifier),
      );

      expect(forbidden).toEqual([]);
    });

    it('does not import Node built-ins, packages, or anything outside this folder', () => {
      const outsiders = imports.filter((specifier) => !/^\.\/[\w-]+\.js$/.test(specifier));

      expect(outsiders).toEqual([]);
    });

    it('only imports files that exist in this folder', () => {
      imports.forEach((specifier) => expect(existsSync(join(EVALUATOR_DIR, specifier))).toBe(true));
    });

    it('does not use time, randomness, the environment, timers or the network', () => {
      expect(findImpureGlobals(source)).toEqual([]);
    });
  });
});

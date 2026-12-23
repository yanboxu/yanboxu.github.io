#!/usr/bin/env node
/* Build-time only: convert trusted authored TeX to native MathML.
 * Install the ordinary MIT-licensed KaTeX package: npm install --no-save katex@0.16.47
 * The optional --katex-module path is useful in an existing development runtime.
 */
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';

const args = process.argv.slice(2);
const moduleIndex = args.indexOf('--katex-module');
let imported;
try {
  imported = moduleIndex >= 0
    ? await import(pathToFileURL(path.resolve(args[moduleIndex + 1])).href)
    : await import('katex');
} catch (error) {
  console.error('KaTeX is a build-time dependency. Run npm install --no-save katex@0.16.47 in this project, then rebuild.');
  throw error;
}
const katex = imported.default || imported;
const expressions = JSON.parse(fs.readFileSync(0, 'utf8'));
if (!Array.isArray(expressions) || expressions.some(value => typeof value !== 'string')) throw new Error('Expected an array of TeX expressions.');
const result = {};
for (const expression of expressions) {
  const rendered = katex.renderToString(expression, {
    output: 'mathml', displayMode: false, throwOnError: true, strict: 'error',
    trust: false, maxSize: 20, maxExpand: 1000
  });
  const math = rendered.match(/<math\b[\s\S]*<\/math>/);
  if (!math) throw new Error('No MathML was produced for ' + expression);
  result[expression] = '<span class="gpt-math">' + math[0] + '</span>';
}
process.stdout.write(JSON.stringify({version: katex.version, expressions: result}));

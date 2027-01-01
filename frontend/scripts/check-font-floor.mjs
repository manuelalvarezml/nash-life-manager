import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MIN_PX = 18;
const REM_PX = 16;
const SRC_DIR = new URL('../src/', import.meta.url);
const violations = [];
const variables = new Map();

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = new URL(entry.name, directory);
    if (entry.isDirectory()) files.push(...await collectFiles(new URL(`${entry.name}/`, directory)));
    else if (/\.(css|tsx?|jsx?)$/.test(entry.name) && !/\.(?:test|spec)\./.test(entry.name)) files.push(target);
  }
  return files;
}

// Preserve newlines so diagnostics point to the original source, not a stripped copy.
function withoutComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function splitArguments(value) {
  let depth = 0;
  let start = 0;
  const arguments_ = [];
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '(') depth += 1;
    if (value[index] === ')') depth -= 1;
    if (value[index] === ',' && depth === 0) {
      arguments_.push(value.slice(start, index).trim());
      start = index + 1;
    }
  }
  arguments_.push(value.slice(start).trim());
  return arguments_;
}

// Relative em values are checked against the smallest permitted parent size.
// Fluid sizes need an explicit lower bound; viewport units alone can shrink too far.
function minimumPixels(rawValue, seen = new Set()) {
  const value = rawValue.trim().replace(/\s*!important\s*$/, '');
  const literal = value.match(/^([\d.]+)(px|rem|em|%)?$/);
  if (literal) {
    const scale = { px: 1, rem: REM_PX, em: MIN_PX, '%': MIN_PX / 100 }[literal[2] || 'px'];
    return Number(literal[1]) * scale;
  }
  if (/^(inherit|unset|revert|revert-layer)$/.test(value)) return MIN_PX;
  const call = value.match(/^(var|clamp|min|max)\(([\s\S]*)\)$/);
  if (!call) return null;
  const args = splitArguments(call[2]);
  if (call[1] === 'var') {
    const name = args[0];
    if (seen.has(name)) return null;
    const definitions = variables.get(name) || (args[1] ? [args[1]] : []);
    const resolved = definitions.map((definition) => minimumPixels(definition, new Set([...seen, name])));
    return resolved.length && resolved.every((size) => size !== null) ? Math.min(...resolved) : null;
  }
  const sizes = args.map((argument) => minimumPixels(argument, seen));
  if (call[1] === 'clamp') {
    // Check both fixed bounds; the fluid middle is allowed to use viewport units.
    return sizes.length === 3 && sizes[0] !== null && sizes[2] !== null ? Math.min(sizes[0], sizes[2]) : null;
  }
  if (call[1] === 'max') {
    const known = sizes.filter((size) => size !== null);
    return known.length ? Math.max(...known) : null;
  }
  return sizes.every((size) => size !== null) ? Math.min(...sizes) : null;
}

function report(file, content, index, label, value) {
  const minimum = minimumPixels(value);
  if (minimum !== null && minimum >= MIN_PX) return;
  const line = content.slice(0, index).split('\n').length;
  const detail = minimum === null ? `cannot verify a minimum: ${value}` : `${value} = ${minimum}px`;
  violations.push(`${path.relative(process.cwd(), fileURLToPath(file))}:${line} ${label}: ${detail}`);
}

const sources = await Promise.all((await collectFiles(SRC_DIR)).map(async (file) => ({
  file,
  content: withoutComments(await readFile(file, 'utf8')),
})));

for (const { file, content } of sources) {
  if (!file.pathname.endsWith('.css')) continue;
  for (const match of content.matchAll(/(--[\w-]+)\s*:\s*([^;{}]+);/g)) {
    variables.set(match[1], [...(variables.get(match[1]) || []), match[2].trim()]);
  }
}

for (const { file, content } of sources) {
  for (const match of content.matchAll(/\bfont-size\s*:\s*([^;{}]+);/g)) {
    report(file, content, match.index, 'CSS font-size', match[1]);
  }
  if (file.pathname.endsWith('.css')) {
    for (const match of content.matchAll(/(--(?:[\w-]*font(?:-size|-min)?|text-(?:xs|sm|base|lg|xl|[2-9]xl)))\s*:\s*([^;{}]+);/g)) {
      // Font family/weight variables are not sizes; min and size tokens always are.
      if (/font/.test(match[1]) && !/(?:font-size|font-min)$/.test(match[1])) continue;
      report(file, content, match.index, `CSS variable ${match[1]}`, match[2]);
    }
  }
  for (const match of content.matchAll(/\btext-\[(?:length:)?([^\]]+)\]/g)) {
    const value = match[1].replaceAll('_', ' ');
    if (match[0].startsWith('text-[length:') || /^(?:[\d.]|clamp\(|min\(|max\()/i.test(value)) {
      report(file, content, match.index, 'Tailwind arbitrary size', value);
    }
  }
  for (const match of content.matchAll(/(?<!-)\btext-(xs|sm|base)(?![\w-])/g)) {
    const line = content.slice(0, match.index).split('\n').length;
    violations.push(`${path.relative(process.cwd(), fileURLToPath(file))}:${line} text-${match[1]} is forbidden; use text-lg or larger.`);
  }
  for (const match of content.matchAll(/\bfontSize\s*(?:=|:)\s*(?:\{\s*)?(?:["'`]([^"'`]+)["'`]|([\d.]+))/g)) {
    report(file, content, match.index, 'SVG/JS fontSize', match[1] || match[2]);
  }
  for (const match of content.matchAll(/\bfont-size\s*=\s*["']([^"']+)["']/g)) {
    report(file, content, match.index, 'SVG font-size', match[1]);
  }
}

if (violations.length) {
  console.error(`Nash typography floor is ${MIN_PX}px. Found:\n${violations.join('\n')}`);
  process.exit(1);
}

console.log(`Typography floor OK: all font sizes are at least ${MIN_PX}px, including CSS variables, responsive bounds, utility classes, and SVG text.`);

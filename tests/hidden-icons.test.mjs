/**
 * Issue #51: an element that carries a Font Awesome class is hidden with `display: none !important`, or not by CSS at all. Foundry puts
 * the module's stylesheets in a cascade layer, and Font Awesome's `.fa-solid { display: … }`, loaded outside the layers by another
 * module, beats every normal rule of a layer whatever its selector.
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const moduleDir = join(import.meta.dirname, "..", "module");

/** The `ddu-…` classes written in the same tag (or `className`) as a Font Awesome class. */
function iconClasses(source) {
  const constants = new Map([...source.matchAll(/const (\w+) = "([^"]*)"/g)].map(m => [m[1], m[2]]));
  const text = source.replace(/\$\{(\w+)\}/g, (all, name) => constants.get(name) ?? all);
  const written = [...text.matchAll(/<[a-z]+\b[^<>]*|className\s*=[^;]*/g)].map(m => m[0]).filter(t => /\bfa-[a-z]/.test(t));
  return written.flatMap(t => t.match(/\bddu-[\w-]*\w/g) ?? []);
}

/** The selectors hiding an icon by a `display: none` that an unlayered rule can beat. */
function beatable(css, icons) {
  const out = [];
  for ( const [, selectors, body] of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g) ) {
    if ( !/(?:^|[;\s])display\s*:\s*none\s*(?:;|$)/.test(body.trim()) ) continue;
    for ( const selector of selectors.split(",").map(s => s.trim()) ) {
      const target = selector.split(/[\s>+~]+/).at(-1);   // what the rule hides: the last part of the selector
      const classes = target.replace(/:not\([^)]*\)/g, "").match(/\.[\w-]+/g) ?? [];
      if ( /^i(?![\w-])/.test(target) || classes.some(c => c.startsWith(".fa-") || icons.has(c.slice(1))) ) out.push(selector);
    }
  }
  return out;
}

const scripts = readdirSync(join(moduleDir, "scripts"), { recursive: true }).filter(f => f.endsWith(".mjs"));
const icons = new Set(scripts.flatMap(f => iconClasses(readFileSync(join(moduleDir, "scripts", f), "utf8"))));

describe("Font Awesome icons hidden by CSS (#51)", () => {
  it("the icons of the module are found in its scripts", () => {
    for ( const name of ["ddu-portrait__skull", "ddu-party__crown", "ddu-party__swords", "ddu-party__hand", "ddu-party__inspiration", "ddu-awaiting"] ) {
      expect([...icons]).toContain(name);
    }
  });

  it.each(readdirSync(join(moduleDir, "styles")).filter(f => f.endsWith(".css")))("%s: no icon hidden by a rule an unlayered Font Awesome beats", file => {
    expect(beatable(readFileSync(join(moduleDir, "styles", file), "utf8"), icons)).toEqual([]);
  });

  it("the guard sees the rule of the issue, and lets the others through", () => {
    const known = new Set(["ddu-portrait__skull"]);
    expect(beatable(".a, .ddu-portrait__skull { left: 0; display: none; color: red }", known)).toEqual([".ddu-portrait__skull"]);
    expect(beatable("@media print { .a > i { display: none } }", known)).toEqual([".a > i"]);
    expect(beatable(".x:not(.y) .ddu-portrait__skull { display: none !important; } .ddu-portrait__skull .text { display: none; }"
      + " .ddu-portrait__skull { display: block; visibility: hidden; } .ddu-bar[hidden] { display: none; }", known)).toEqual([]);
  });
});

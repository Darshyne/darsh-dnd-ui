// Minimal ESLint: probable errors only, no style rule (structure audit of 2026-12-07, §6).
// Run: npm run lint   — not a CI step until the count is zero.
import globals from "globals";

// Globals Foundry V14 and dnd5e put on the page.
const foundry = Object.fromEntries([
  "game", "canvas", "Hooks", "CONFIG", "CONST", "ui", "foundry", "dnd5e", "PIXI", "socket", "libWrapper", "fromUuid", "fromUuidSync",
  "Roll", "ChatMessage", "Actor", "Item", "Token", "TokenDocument", "Combat", "Combatant", "Scene", "User", "Macro", "JournalEntry",
  "ActiveEffect", "MeasuredTemplate", "Region", "Dialog", "Application", "FormApplication", "TextEditor", "AudioHelper",
  "Adventure", "Sequence", "Sequencer"
].map(name => [name, "readonly"]));

const rules = {
  // Removing keys by destructuring (`const { _id, ...rest } = data`) is not an unused variable.
  "no-unused-vars": ["warn", { ignoreRestSiblings: true }],
  "no-undef": "error",
  "no-empty": "warn",
  "no-dupe-keys": "error",
  "no-duplicate-imports": "warn"
};

export default [
  // .claude/ (the app's worktrees) and dist/ are copies, not sources.
  // tools/macros: macro bodies (top-level return and await inside the async function Foundry builds), not parseable as files.
  { ignores: ["node_modules/**", ".claude/**", "dist/**", "prive/**", "module/packs/**", "docs/**", "tools/macros/**"] },
  { files: ["**/*.mjs", "**/*.js"], languageOptions: { ecmaVersion: "latest", sourceType: "module" }, rules },
  { files: ["module/**"], languageOptions: { globals: { ...globals.browser, ...foundry } } },
  { files: ["tools/**", "tests/**", "*.mjs"], languageOptions: { globals: { ...globals.node } } },
  // Unit tests stub the Foundry globals on globalThis.
  { files: ["tests/**"], languageOptions: { globals: { ...foundry } } },
  // Scenarios and their helpers send functions to run in the Foundry page.
  { files: ["tools/scenarios/**", "tools/lib/**"], languageOptions: { globals: { ...globals.browser, ...foundry } } }
];

# DAS · Combat UI (`darsh-dnd-ui`)

[![Tests](https://github.com/Darshyne/darsh-dnd-ui/actions/workflows/tests.yml/badge.svg)](https://github.com/Darshyne/darsh-dnd-ui/actions/workflows/tests.yml)

**[Website](https://darshyne.github.io)** · **[Discord](https://discord.gg/PDSq8dYdTP)** (questions, bugs, ideas)

> **Beta.** Darshyne's Automation Suite is still in beta: not every spell and feature is covered yet, and things may change
> between versions. If something doesn't behave as it should, tell us on [Discord](https://discord.gg/PDSq8dYdTP) or
> [open an issue](https://github.com/Darshyne/darsh-dnd-ui/issues).

Part of **Darshyne's Automation Suite (DAS)**. A Baldur's Gate 3-style combat UI for **Foundry VTT V14** and
**dnd5e 6.x**:

- the bottom **Bar**: tabbed actions, a drag-and-drop layout saved per actor, a level drawer for upcastable
  spells, weapon sets, a d20 panel, and an end-turn button with a movement ring;
- the **Party**: a column of character portraits on the side of the screen;
- the **Strip**: the turn order across the top of the screen, during combat.

It replaces BG3 Inspired HUD, Party HUD and Carousel Combat Tracker (declared as conflicts). It **requires the
[`dnd5e-combat`](https://github.com/Darshyne/dnd5e-combat) engine**, whose UI API it reads (`api.ui`: turn
budget, movement, reasons why an action is greyed out, multiattack, light) without recomputing anything itself.
No code or image from the replaced modules or from the game is reused.

### Carried lights

Use the flame next to the active portrait to equip and toggle a light source. A hood button appears for a lit
hooded lantern, and **Configure Controls → DAS · Combat UI** lets you bind a key to toggle its hood.
The token's **States and effects** menu also offers **Put out** for a lit source.
See the [carried lights guide (French)](https://github.com/Darshyne/dnd5e-combat/blob/main/docs/eclairage.md).

### Colours

Every colour of the interface can be changed: **Configure Settings → DAS · Combat UI → Interface colours**. Pick a
built-in theme — **BG3** (default), **Gothic Mist** (plum and magenta), **Parchment** (light) and **Shadow Parchment**
(dark) — or adjust each colour and its opacity while watching the interface change, then save it under a name.
Themes can be **exported** to a JSON file and **imported** on another world or computer. Each user picks their own
theme, or follows the **table theme** chosen by the GM (who can share their own themes with the table).

## Installation

In Foundry (or on The Forge), *Install Module* → paste the manifest URL:

```
https://github.com/Darshyne/darsh-dnd-ui/releases/latest/download/module.json
```

From source: the Foundry module is the `module/` subfolder, to copy or link into `Data/modules/darsh-dnd-ui`.
Tests: `npm install && npm test`.

Under active development.

## Translations

The module ships in English, French, Brazilian Portuguese (pt-BR translation by Henrique, [@henriquebot](https://github.com/henriquebot)) and Italian. To add a language, copy `module/lang/en.json` to
`module/lang/<code>.json`, translate the values (keep the keys and the `{placeholders}` as they are), and add an
entry to `languages` in `module/module.json`. Any key missing from a translation falls back to English.

## License

Code under the MIT license (see `LICENSE`).

This work includes material from the System Reference Document 5.2 ("SRD 5.2") by Wizards of the Coast LLC,
available at https://www.dndbeyond.com/srd. The SRD 5.2 is licensed under the Creative Commons Attribution 4.0
International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. This module is not
affiliated with, nor endorsed by, Wizards of the Coast.

"use client";

import { useState } from "react";
import {
  ACCENTS, BLOCKS, DEFAULT_PREFS, DENSITIES, PREFS_COOKIE, prefsAttributes, saveCookie, THEMES, type Prefs,
} from "../lib/prefs";

export function Settings({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState(initial);

  const save = (next: Prefs) => {
    setPrefs(next);
    for (const [name, value] of Object.entries(prefsAttributes(next))) document.documentElement.setAttribute(name, value);
    saveCookie(PREFS_COOKIE, JSON.stringify(next));
  };

  const choice = <K extends "theme" | "accent" | "density">(key: K, title: string, options: Record<string, string>) => (
    <fieldset>
      <legend>{title}</legend>
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="check">
          <input type="radio" name={key} checked={prefs[key] === value} onChange={() => save({ ...prefs, [key]: value })} />
          {label}
        </label>
      ))}
    </fieldset>
  );

  return (
    <>
      <button type="button" className="button-secondary" popoverTarget="settings" data-tour="settings">Настроить вид</button>
      <div id="settings" popover="auto">
        {choice("theme", "Тема", THEMES)}
        {choice("accent", "Цвет акцента", ACCENTS)}
        {choice("density", "Плотность таблиц", DENSITIES)}
        <fieldset>
          <legend>Блоки на «Обзоре»</legend>
          {Object.entries(BLOCKS).map(([id, label]) => {
            const block = id as keyof typeof BLOCKS;
            const shown = !prefs.hidden.includes(block);
            return (
              <label key={id} className="check">
                <input
                  type="checkbox"
                  checked={shown}
                  onChange={() => save({ ...prefs, hidden: shown ? [...prefs.hidden, block] : prefs.hidden.filter((b) => b !== block) })}
                />
                {label}
              </label>
            );
          })}
        </fieldset>
        <button type="button" className="button-secondary" onClick={() => save(DEFAULT_PREFS)}>Сбросить</button>
      </div>
    </>
  );
}

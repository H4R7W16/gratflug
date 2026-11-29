import {t as locText} from './i18n.mjs';
export const FLIGHT_MODES = Object.freeze({
  beginner: {label:locText("Einsteiger"), description:locText("Sanfte Reaktion und mehr Führung.")},
  advanced: {label:locText("Fortgeschritten"), description:locText("Engere Kurven und steilere Sturzflüge.")},
  extreme: {label:locText("Extrem"), description:locText("Schnellste Richtungswechsel und stärkste Reaktion auf deine Eingaben.")},
});
const order=Object.keys(FLIGHT_MODES);

export function normalizeFlightMode(id) {
  return typeof id==='string'&&Object.hasOwn(FLIGHT_MODES,id)?id:'beginner';
}

export function nextFlightMode(id,direction) {
  const index=order.indexOf(normalizeFlightMode(id));
  return order[(index+Math.sign(direction)+order.length)%order.length];
}

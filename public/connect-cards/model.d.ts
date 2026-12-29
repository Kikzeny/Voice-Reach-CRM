export type Occasion = "newyear" | "birthday" | "anniversary" | "gratitude" | "valentine" | "holiday";
export type Card = {name:string;business:string;phone:string;occasion:Occasion;language:"en"|"es";palette:"evergreen"|"champagne"|"midnight";start:string};
export const themeNames: Record<Occasion,string>;
export const palettes: Card["palette"][];
export function normalizeCard(value: unknown): Card | null;
export function encodeCard(value: unknown): string | null;
export function decodeCard(fragment: string): Card | null;
export function dayKey(now?: Date,eastern?: boolean): string;

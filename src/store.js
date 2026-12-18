import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';

const FILE = path.join(process.cwd(), 'data', 'deals.json');

async function readAll() {
  try {
    return JSON.parse(await readFile(FILE, 'utf8'));
  } catch {
    return { deals: [] };
  }
}

async function writeAll(db) {
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, JSON.stringify(db, null, 2));
}

export async function listDeals() {
  const db = await readAll();
  return db.deals;
}

export async function getDeal(id) {
  const db = await readAll();
  return db.deals.find((d) => d.id === id) || null;
}

export async function saveDeal(deal) {
  const db = await readAll();
  const i = db.deals.findIndex((d) => d.id === deal.id);
  if (i === -1) db.deals.push(deal);
  else db.deals[i] = deal;
  await writeAll(db);
  return deal;
}

export function newId(prefix = 'deal') {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

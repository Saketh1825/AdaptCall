import { openDB } from 'idb';

// Care cards live only on this device, and open without any internet.
const db = () => openDB('oriel', 1, { upgrade: (d) => { d.createObjectStore('cards', { keyPath: 'id' }); } });

export const saveCard = async (card) => (await db()).put('cards', { ...card, savedAt: Date.now() });
export const getCard = async (id) => (await db()).get('cards', id);
export const listCards = async () => (await (await db()).getAll('cards')).filter((c) => c.points.length).sort((a, b) => b.savedAt - a.savedAt);
export const deleteCard = async (id) => (await db()).delete('cards', id);

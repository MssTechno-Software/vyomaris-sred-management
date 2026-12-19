/** The shared views, reading the demo database. */
import { createViews } from '@/data/views';
import { db } from './database';

export const views = createViews(db);
export const { userRef, clientRef, entityScope, documentView, documentsOf, requirementViewById, projectView, ideaView } = views;

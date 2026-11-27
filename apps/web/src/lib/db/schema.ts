import type { FigmaPayload, SvgIcon, TokensPayload, ViewportKind } from '@tokenlift/extractor/browser';
import { boolean, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const profiles = pgTable('profiles', {
  id: uuid('id').primaryKey(),
  displayName: text('display_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const extractions = pgTable('extractions', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id')
    .notNull()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  url: text('url').notNull(),
  viewports: jsonb('viewports').$type<ViewportKind[]>().notNull().default(['desktop']),
  status: text('status').$type<'queued' | 'running' | 'done' | 'failed'>().notNull().default('queued'),
  step: text('step').notNull().default('Queued'),
  error: text('error'),
  title: text('title'),
  screenshotUrl: text('screenshot_url'),
  tokens: jsonb('tokens').$type<TokensPayload | null>(),
  markdown: text('markdown'),
  figma: jsonb('figma').$type<FigmaPayload | null>(),
  icons: jsonb('icons').$type<SvgIcon[] | null>(),
  pagesScanned: jsonb('pages_scanned').$type<string[]>().notNull().default([]),
  isPublic: boolean('is_public').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const extractionVersions = pgTable('extraction_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  extractionId: uuid('extraction_id')
    .notNull()
    .references(() => extractions.id, { onDelete: 'cascade' }),
  versionNumber: text('version_number').notNull(),
  tokens: jsonb('tokens').$type<TokensPayload | null>(),
  markdown: text('markdown'),
  changeSummary: text('change_summary'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type ExtractionRow = typeof extractions.$inferSelect;
export type ExtractionVersionRow = typeof extractionVersions.$inferSelect;

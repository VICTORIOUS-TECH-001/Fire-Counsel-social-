import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  closeNeonPool,
  createNeonAppDatabaseStore,
  databaseErrorCode,
  getNeonPool,
  isDatabaseConfigured,
  normalizeDatabaseUrl,
} from '../src/server/neonDatabase.ts';

function fakeNeon() {
  let payload;
  let revision = 0;
  const calls = [];
  const queryable = {
    async query(text, values = []) {
      calls.push({ text, values });
      const sql = String(text).trim().toLowerCase();
      if (sql.startsWith('select payload from fire_counsel.app_state')) {
        return { rows: payload === undefined ? [] : [{ payload }], rowCount: payload === undefined ? 0 : 1 };
      }
      if (sql.startsWith('insert into fire_counsel.app_state')) {
        if (sql.includes('on conflict (id) do nothing')) {
          if (payload !== undefined) return { rows: [], rowCount: 0 };
          payload = JSON.parse(values[1]);
          revision = 1;
          return { rows: [{ payload }], rowCount: 1 };
        }
        payload = JSON.parse(values[1]);
        revision += 1;
        return { rows: [], rowCount: 1 };
      }
      return { rows: [{ '?column?': 1 }], rowCount: 1 };
    },
  };
  return {
    queryable,
    calls,
    get payload() { return payload; },
    get revision() { return revision; },
  };
}

test('DATABASE_URL normalization handles assignment wrappers and quoted Render/Neon values without exposing them', () => {
  const url = 'postgresql://fire_counsel:private@ep-example.neon.tech/firecounsel?sslmode=require';
  assert.equal(normalizeDatabaseUrl(`export DATABASE_URL='${url}'`), url);
  assert.equal(normalizeDatabaseUrl(`psql "${url}"`), url);
  assert.equal(normalizeDatabaseUrl('  '), '');
  assert.equal(isDatabaseConfigured({ DATABASE_URL: `"${url}"` }), true);
  assert.equal(isDatabaseConfigured({}), false);
  assert.equal(databaseErrorCode(new Error('DATABASE_URL is not configured.')), 'database_url_missing');
  assert.equal(databaseErrorCode(Object.assign(new Error('rejected'), { code: '28P01' })), 'database_auth_failed');
});

test('Neon connections force PostgreSQL TLS with certificate verification', async () => {
  const pool = getNeonPool({ DATABASE_URL: 'postgresql://test-user:test-password@db.example.test/firecounsel?sslmode=disable' });
  assert.match(pool.options.connectionString, /sslmode=verify-full/);
  assert.deepEqual(pool.options.ssl, { rejectUnauthorized: true });
  await closeNeonPool();
});

test('Neon store lazily imports a legacy snapshot once, serializes writes, and restores the canonical state', async () => {
  const fake = fakeNeon();
  const store = createNeonAppDatabaseStore(fake.queryable, { migrationSql: 'SELECT 1' });
  const seed = { users: [], exams: [], examMarkingJobs: [], examMarkingReports: [], examDocuments: [] };
  const legacy = {
    ...seed,
    users: [{ id: 'firebase-user-1' }],
    exams: [{ id: 'exam-1', userId: 'firebase-user-1' }],
    examMarkingJobs: [{ id: 'job-1', studentId: 'firebase-user-1', stage: 'QUEUED' }],
    examMarkingReports: [{ id: 'report-1', studentId: 'firebase-user-1' }],
    examDocuments: [{ id: 'document-1', ownerId: 'firebase-user-1', storagePath: '/opt/render/project/src/.data/exam-documents/one.pdf' }],
  };
  let legacyReads = 0;
  const initial = await store.initialize(seed, () => { legacyReads += 1; return legacy; });
  assert.deepEqual(initial, legacy);
  assert.equal(legacyReads, 1);
  assert.equal(fake.calls.filter((call) => String(call.text).trim() === 'SELECT 1').length, 1);

  const alreadyInitialized = await store.initialize(seed, () => { legacyReads += 1; return seed; });
  assert.deepEqual(alreadyInitialized, legacy);
  assert.equal(legacyReads, 1, 'the legacy file is not consulted after Neon has a canonical state');

  await Promise.all([
    store.save({ ...legacy, marker: 'second' }),
    store.save({ ...legacy, marker: 'third' }),
  ]);
  assert.equal(fake.payload.marker, 'third');
  assert.equal(fake.revision, 3);

  const reloaded = createNeonAppDatabaseStore(fake.queryable, { migrationSql: 'SELECT 1' });
  assert.deepEqual(await reloaded.initialize(seed), fake.payload);
  assert.equal(fake.payload.exams[0].id, 'exam-1');
  assert.equal(fake.payload.examMarkingJobs[0].stage, 'QUEUED');
  assert.equal(fake.payload.examMarkingReports[0].id, 'report-1');
  assert.equal(fake.payload.examDocuments[0].storagePath, legacy.examDocuments[0].storagePath);
});

test('the migration targets the existing Neon database with one canonical PostgreSQL app-state table', async () => {
  const migration = await readFile(new URL('../migrations/001_exammark_neon.sql', import.meta.url), 'utf8');
  assert.match(migration, /CREATE SCHEMA IF NOT EXISTS fire_counsel/i);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS fire_counsel\.app_state/i);
  assert.match(migration, /payload jsonb NOT NULL/i);
  assert.match(migration, /001_exammark_neon/i);
  assert.doesNotMatch(migration, /CREATE DATABASE/i);
});

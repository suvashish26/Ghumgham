import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runLocalWorkflow } from '../server/ai/workflows.js';
import { GhumGhamStore } from '../server/db/store.js';
import {
  evaluatePlaceFreshness,
  HOURS_TTL_MS,
  METADATA_TTL_MS,
} from '../server/maps/cachePolicy.js';
import {
  buildMultiStopRouteUrl,
  estimateCommuteLeg,
  kathmanduNow,
  optimizeStopSequence,
} from '../server/maps/kathmandu.js';
import { SEED_KATHMANDU_PLACES } from '../server/maps/seedPlaces.js';
import { estimateCommuteLegAsync, kathmanduTrafficMultiplier } from '../server/maps/osrm.js';

process.env.GHUMGHAM_OFFLINE = '1';

describe('Free OSRM routing helpers', () => {
  it('applies Kathmandu traffic multipliers by time of day', () => {
    assert.equal(kathmanduTrafficMultiplier(10, 0), 1.4);
    assert.equal(kathmanduTrafficMultiplier(17, 0), 1.7);
    assert.equal(kathmanduTrafficMultiplier(21, 0), 1.0);
  });

  it('falls back to haversine routing when offline', async () => {
    const store = new GhumGhamStore(':memory:');
    const from = SEED_KATHMANDU_PLACES[0];
    const to = SEED_KATHMANDU_PLACES.find((p) => p.id !== from.id)!;
    const leg = await estimateCommuteLegAsync(store, from, to, {
      hour24: 17,
      transportMode: 'car',
    });
    assert.equal(leg.provider, 'haversine');
    assert.equal(leg.trafficMultiplier, 1.7);
    assert.ok(leg.estimatedMinutes > 0);

    const walkLeg = await estimateCommuteLegAsync(store, from, to, {
      hour24: 17,
      transportMode: 'walk',
    });
    assert.equal(walkLeg.trafficMultiplier, 1.0);
    store.close();
  });

  it('reports Kathmandu local time regardless of server timezone', () => {
    const now = kathmanduNow();
    assert.ok(now.hour24 >= 0 && now.hour24 <= 23);
    assert.ok(now.minute >= 0 && now.minute <= 59);
  });
});

describe('GhumGham KTM cache TTL policy', () => {
  it('returns HIT within 3h, REFRESH_HOURS between 3h and 7d, LIVE_FETCH after 7d', () => {
    const now = 1_750_000_000_000;
    assert.equal(
      evaluatePlaceFreshness(
        { source: 'google_live', hoursFetchedAt: now - 60_000, metadataFetchedAt: now - 60_000 },
        now,
      ).decision,
      'HIT',
    );
    assert.equal(
      evaluatePlaceFreshness(
        {
          source: 'sqlite_cache',
          hoursFetchedAt: now - HOURS_TTL_MS - 1000,
          metadataFetchedAt: now - 24 * 60 * 60 * 1000,
        },
        now,
      ).decision,
      'REFRESH_HOURS',
    );
    assert.equal(
      evaluatePlaceFreshness(
        {
          source: 'sqlite_cache',
          hoursFetchedAt: now - 1000,
          metadataFetchedAt: now - METADATA_TTL_MS - 1000,
        },
        now,
      ).decision,
      'LIVE_FETCH',
    );
  });
});

describe('Kathmandu route sequencing & commute estimator', () => {
  it('minimizes river crossings and estimates longer rush-hour commutes', () => {
    const jham = SEED_KATHMANDU_PLACES.find((p) => p.neighborhood === 'Jhamsikhel')!;
    const patan = SEED_KATHMANDU_PLACES.find((p) => p.neighborhood === 'Patan')!;
    const lazimpat = SEED_KATHMANDU_PLACES.find((p) => p.neighborhood === 'Lazimpat')!;

    const ordered = optimizeStopSequence([jham, lazimpat, patan], 'Jhamsikhel');
    assert.equal(ordered[0].neighborhood, 'Jhamsikhel');
    assert.equal(ordered[1].neighborhood, 'Patan');
    assert.equal(ordered[2].neighborhood, 'Lazimpat');

    const peakLeg = estimateCommuteLeg(jham, lazimpat, { hour24: 17, transportMode: 'car' });
    const offPeakLeg = estimateCommuteLeg(jham, lazimpat, { hour24: 21, transportMode: 'car' });
    assert.ok(peakLeg.estimatedMinutes > offPeakLeg.estimatedMinutes);

    const routeUrl = buildMultiStopRouteUrl(ordered, 'driving');
    assert.ok(routeUrl.startsWith('https://www.google.com/maps/dir/?api=1'));
    assert.ok(routeUrl.includes('waypoints='));
  });
});

describe('SQLite store & workflows', () => {
  it('persists custom skills, preferences, prompts, and favorites', () => {
    const store = new GhumGhamStore(':memory:');
    const created = store.upsertSkill({
      id: 'skill-test',
      slug: 'patan-evening',
      name: 'Patan Evening',
      description: 'Quick Patan walk',
      neighborhoods: ['Patan'],
      vibe: 'chill',
      budgetNpr: 1200,
      categories: ['cafe', 'newari'],
      constraints: ['open-now'],
      promptTemplate: '/plan-outing in Patan under Rs. 1200',
      updatedAt: Date.now(),
    });
    assert.equal(store.getSkillBySlug('/patan-evening')?.id, created.id);
    assert.equal(store.deleteSkill(created.id), true);

    store.addFavorite(SEED_KATHMANDU_PLACES[0], 'Great espresso');
    assert.equal(store.listFavorites().length, 1);
    store.close();
  });

  it('executes core slash commands and natural Kathmandu queries with tool traces', async () => {
    const store = new GhumGhamStore(':memory:');

    const openNow = await runLocalWorkflow(
      'where should we go right now near Jhamsikhel that is still open?',
      store,
    );
    assert.ok((openNow.spots?.length ?? 0) > 0);
    assert.ok(openNow.trace.some((t) => t.toolName === 'find_spots'));

    const budgetHangout = await runLocalWorkflow(
      'plan a budget-friendly evening hangout with good coffee and dinner under Rs. 1500 per person',
      store,
    );
    assert.ok(budgetHangout.plan);
    assert.ok(budgetHangout.plan!.stops.length >= 2);

    const familySpot = await runLocalWorkflow(
      'find a family-friendly Saturday spot with parking and garden seating',
      store,
    );
    assert.ok((familySpot.spots?.length ?? 0) > 0);

    const thakali = await runLocalWorkflow('/thakali-and-food in Lazimpat', store);
    assert.equal(thakali.command, '/thakali-and-food');
    assert.ok((thakali.spots?.length ?? 0) > 0);

    const surprise = await runLocalWorkflow('/surprise-plan evening chill after 5 PM', store);
    assert.equal(surprise.command, '/surprise-plan');
    assert.ok(surprise.plan);
    assert.ok(surprise.plan!.backupOptions.length > 0);

    store.close();
  });
});

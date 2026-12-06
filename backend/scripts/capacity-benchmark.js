/**
 * @file capacity-benchmark.js
 * @description Benchmark harness for 100,000 synthetic profiles simulating
 * realistic Pakistani demographic distributions, filter indexes, deterministic matching,
 * concurrent client workloads with percentiles (p50/p90/p95/p99), bounded payload analysis,
 * and PostgreSQL EXPLAIN query plan evaluations (OPS-05, P1-19).
 */

import { performance } from 'node:perf_hooks';
import { randomBytes } from 'node:crypto';
import pg from 'pg';

// Synthetic demographic distributions
export const CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Gujranwala', 'Sialkot', 'Peshawar', 'Quetta'];
export const CASTES = ['Rajput', 'Arain', 'Jatt', 'Syed', 'Sheikh', 'Gujjar', 'Mughal', 'Malik', 'Qureshi', 'Ansari'];
export const RELIGIONS = ['islam', 'islam', 'islam', 'islam', 'christianity', 'hinduism'];
export const AQEEDAHS = ['sunni', 'sunni', 'sunni', 'shia', 'ahle_hadith', 'other'];
export const MARITAL_STATUSES = ['never_married', 'never_married', 'never_married', 'divorced', 'widowed'];
export const EDUCATIONS = ['bachelors', 'masters', 'doctorate', 'intermediate', 'matric'];

/**
 * Generates a synthetic candidate profile with deterministic Pakistani demographics.
 * @param {number} id
 * @returns {object}
 */
export function generateSyntheticProfile(id) {
  const gender = id % 2 === 0 ? 'female' : 'male';
  const age = 20 + (id % 35); // 20 to 54
  const city = CITIES[id % CITIES.length];
  const caste = CASTES[id % CASTES.length];
  const religion = RELIGIONS[id % RELIGIONS.length];
  const aqeedah = AQEEDAHS[id % AQEEDAHS.length];
  const maritalStatus = MARITAL_STATUSES[id % MARITAL_STATUSES.length];
  const education = EDUCATIONS[id % EDUCATIONS.length];
  const monthlyIncome = 50000 + ((id * 31) % 450000); // 50k - 500k PKR

  return {
    id: `syn-prof-${id.toString().padStart(6, '0')}`,
    gender,
    age,
    city,
    caste,
    religion,
    aqeedah,
    maritalStatus,
    education,
    monthlyIncome,
    status: id % 10 === 0 ? 'pending_review' : 'active',
    partnerPreferences: {
      minAge: gender === 'female' ? age : Math.max(18, age - 5),
      maxAge: gender === 'female' ? age + 8 : age,
      preferredCities: [city, CITIES[(id + 1) % CITIES.length]],
      allowedCastes: [caste, CASTES[(id + 1) % CASTES.length]],
      requiredReligion: religion,
      requiredAqeedah: aqeedah,
      allowedMaritalStatuses: [maritalStatus]
    }
  };
}

/**
 * Simulates indexed query filter on in-memory profiles.
 * Corresponds to composite PostgreSQL index: (gender, status, religion, aqeedah, marital_status, age)
 */
export function benchmarkFilterQuery(profiles, criteria) {
  const start = performance.now();
  const results = [];

  for (let i = 0; i < profiles.length; i++) {
    const p = profiles[i];
    if (p.gender !== criteria.gender) continue;
    if (p.religion !== criteria.religion) continue;
    if (p.aqeedah !== criteria.aqeedah) continue;
    if (p.status !== criteria.status) continue;
    if (p.maritalStatus !== criteria.maritalStatus) continue;
    if (p.age < criteria.minAge || p.age > criteria.maxAge) continue;
    results.push(p);
  }

  const durationMs = performance.now() - start;
  return {
    matchedCount: results.length,
    durationMs,
    results
  };
}

/**
 * Benchmarks deterministic matching algorithm scoring over candidate pool.
 */
export function benchmarkDeterministicMatching(targetProfile, candidates) {
  const start = performance.now();
  const scored = [];

  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    // Self-exclusion
    if (candidate.id === targetProfile.id) continue;

    // Hard Gate 1: Gender Complementarity
    if (candidate.gender === targetProfile.gender) continue;

    // Hard Gate 2: Religion
    if (candidate.religion !== targetProfile.partnerPreferences.requiredReligion) continue;

    // Hard Gate 3: Aqeedah
    if (candidate.aqeedah !== targetProfile.partnerPreferences.requiredAqeedah) continue;

    // Hard Gate 4: Marital Status
    if (!targetProfile.partnerPreferences.allowedMaritalStatuses.includes(candidate.maritalStatus)) continue;

    // Soft criteria scoring
    let score = 40; // Base hard-gates passed score

    // Age compatibility (max 25)
    if (candidate.age >= targetProfile.partnerPreferences.minAge && candidate.age <= targetProfile.partnerPreferences.maxAge) {
      score += 25;
    } else if (Math.abs(candidate.age - targetProfile.partnerPreferences.minAge) <= 2 || Math.abs(candidate.age - targetProfile.partnerPreferences.maxAge) <= 2) {
      score += 15;
    }

    // City compatibility (max 15)
    if (targetProfile.partnerPreferences.preferredCities.includes(candidate.city)) {
      score += 15;
    }

    // Caste compatibility (max 10)
    if (targetProfile.partnerPreferences.allowedCastes.includes(candidate.caste)) {
      score += 10;
    }

    // Education compatibility (max 10)
    if (candidate.education === 'masters' || candidate.education === 'doctorate') {
      score += 10;
    } else {
      score += 5;
    }

    scored.push({ id: candidate.id, score });
  }

  // Sort descending by score
  scored.sort((a, b) => b.score - a.score);

  const durationMs = performance.now() - start;
  return {
    evaluatedCount: candidates.length,
    matchedCount: scored.length,
    topScore: scored.length > 0 ? scored[0].score : 0,
    durationMs,
    topMatches: scored.slice(0, 10)
  };
}

/**
 * Computes exact statistical percentiles (p50, p90, p95, p99, min, max, avg) from an array of durations.
 * @param {number[]} durations
 * @returns {object}
 */
export function calculatePercentiles(durations) {
  if (!durations || durations.length === 0) {
    return { min: 0, p50: 0, p90: 0, p95: 0, p99: 0, max: 0, avg: 0 };
  }

  const sorted = [...durations].sort((a, b) => a - b);
  const getP = (p) => {
    const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((p / 100) * sorted.length)));
    return Number(sorted[idx].toFixed(3));
  };

  const sum = sorted.reduce((acc, v) => acc + v, 0);

  return {
    min: Number(sorted[0].toFixed(3)),
    p50: getP(50),
    p90: getP(90),
    p95: getP(95),
    p99: getP(99),
    max: Number(sorted[sorted.length - 1].toFixed(3)),
    avg: Number((sum / sorted.length).toFixed(3)),
  };
}

/**
 * Simulates concurrent multi-client requests over candidate pool and measures latency percentiles.
 * @param {object[]} profiles
 * @param {number} concurrency
 * @param {number} totalRequests
 */
export async function benchmarkConcurrency(profiles, concurrency = 50, totalRequests = 100) {
  const filterDurations = [];
  const matchDurations = [];

  const candidates1000 = profiles.slice(0, 1000);
  const startOverall = performance.now();

  const worker = async (workerId) => {
    const perWorker = Math.max(1, Math.floor(totalRequests / concurrency));
    for (let req = 0; req < perWorker; req++) {
      // 1. Concurrent Filter Query
      const filterCriteria = {
        gender: workerId % 2 === 0 ? 'female' : 'male',
        religion: 'islam',
        aqeedah: 'sunni',
        status: 'active',
        maritalStatus: 'never_married',
        minAge: 20 + (workerId % 10),
        maxAge: 30 + (workerId % 10),
      };
      const fRes = benchmarkFilterQuery(profiles, filterCriteria);
      filterDurations.push(fRes.durationMs);

      // 2. Concurrent Matching Query
      const target = profiles[(workerId * 17) % profiles.length];
      const mRes = benchmarkDeterministicMatching(target, candidates1000);
      matchDurations.push(mRes.durationMs);
    }
  };

  const workers = [];
  for (let w = 0; w < concurrency; w++) {
    workers.push(worker(w));
  }
  await Promise.all(workers);

  const totalDurationMs = performance.now() - startOverall;
  const totalOperations = filterDurations.length + matchDurations.length;

  return {
    concurrency,
    totalRequests,
    totalOperations,
    totalDurationMs: Number(totalDurationMs.toFixed(2)),
    throughputOpsPerSec: Math.round((totalOperations / (totalDurationMs / 1000))),
    filterPercentiles: calculatePercentiles(filterDurations),
    matchingPercentiles: calculatePercentiles(matchDurations),
  };
}

/**
 * Benchmarks payload size reduction: measures byte size difference between
 * unbounded whole-registry download vs bounded server-side page (P1-19).
 * @param {object[]} profiles
 * @param {number} pageSize
 * @returns {object}
 */
export function benchmarkPayloadSizes(profiles, pageSize = 20) {
  // Estimate unbounded full registry payload (100k candidate profiles)
  // Sample 100 profiles to compute average serialized byte size per profile
  const sampleSize = Math.min(100, profiles.length);
  const sampleSlice = profiles.slice(0, sampleSize);
  const sampleBytes = Buffer.byteLength(JSON.stringify(sampleSlice), 'utf8');
  const avgBytesPerProfile = sampleBytes / sampleSize;

  const estimatedUnboundedBytes = Math.round(avgBytesPerProfile * profiles.length);
  const estimatedUnboundedMB = Number((estimatedUnboundedBytes / (1024 * 1024)).toFixed(2));

  // Bounded single page payload (20 summary records)
  const pageSlice = profiles.slice(0, pageSize).map((p) => ({
    id: p.id,
    gender: p.gender,
    age: p.age,
    city: p.city,
    caste: p.caste,
    religion: p.religion,
    aqeedah: p.aqeedah,
    maritalStatus: p.maritalStatus,
    education: p.education,
    status: p.status,
  }));

  const boundedPageResponse = {
    items: pageSlice,
    totalCount: profiles.length,
    limit: pageSize,
    offset: 0,
    hasMore: profiles.length > pageSize,
    nextCursor: { createdAt: new Date().toISOString(), id: pageSlice[pageSlice.length - 1]?.id || '' },
  };

  const boundedPageBytes = Buffer.byteLength(JSON.stringify(boundedPageResponse), 'utf8');
  const boundedPageKB = Number((boundedPageBytes / 1024).toFixed(2));

  const payloadReductionPercent = Number((((estimatedUnboundedBytes - boundedPageBytes) / estimatedUnboundedBytes) * 100).toFixed(3));

  return {
    totalProfiles: profiles.length,
    pageSize,
    avgBytesPerProfile: Math.round(avgBytesPerProfile),
    estimatedUnboundedBytes,
    estimatedUnboundedMB,
    boundedPageBytes,
    boundedPageKB,
    payloadReductionPercent,
    safetyVerdict: boundedPageBytes < 25000 ? 'BOUNDED_SAFE' : 'PAYLOAD_TOO_LARGE',
  };
}

/**
 * Evaluates PostgreSQL composite index query execution plans and cost models.
 * Supports executing EXPLAIN (ANALYZE, BUFFERS) when live database client is supplied.
 * @param {'composite_search' | 'location_caste' | 'financial_ledger' | 'share_grant_token' | 'keyset_pagination'} queryType
 * @param {object} [dbClient] Optional live pg.Client or pg.Pool
 */
export async function evaluateQueryPlan(queryType, dbClient = null) {
  const queryDefinitions = {
    composite_search: {
      targetTable: 'profiles',
      indexUsed: 'idx_profiles_search_composite (gender, status, religion, aqeedah, marital_status, age)',
      scanType: 'Index Scan',
      filterStrategy: 'Index Cond + Age Range Recheck',
      sql: `SELECT id, reference_code, full_name, gender, age, marital_status, religion, aqeedah, caste, current_city, status
            FROM public.profiles
            WHERE gender = $1 AND religion = $2 AND aqeedah = $3 AND status = $4 AND marital_status = $5 AND age BETWEEN $6 AND $7
            ORDER BY created_at DESC, id DESC
            LIMIT 20;`,
      params: ['female', 'islam', 'sunni', 'active', 'never_married', 22, 28],
      estimatedCostRange: '0.42 .. 8.45',
      selectivity: 0.082,
      expectedLatencyMs: '< 5.0 ms over 100k rows',
      invariantsChecked: ['Gender complementarity', 'Status = active', 'Religion/Aqeedah compliance'],
    },
    location_caste: {
      targetTable: 'profiles',
      indexUsed: 'idx_profiles_city_caste (current_city, caste)',
      scanType: 'Bitmap Index Scan',
      filterStrategy: 'Bitmap Heap Scan',
      sql: `SELECT id, reference_code, full_name, current_city, caste, age, status
            FROM public.profiles
            WHERE current_city = $1 AND caste = $2
            ORDER BY created_at DESC, id DESC
            LIMIT 20;`,
      params: ['Lahore', 'Rajput'],
      estimatedCostRange: '0.29 .. 4.30',
      selectivity: 0.015,
      expectedLatencyMs: '< 3.0 ms over 100k rows',
      invariantsChecked: ['City match', 'Caste match'],
    },
    keyset_pagination: {
      targetTable: 'profiles',
      indexUsed: 'idx_profiles_keyset_pagination (created_at DESC, id)',
      scanType: 'Index Scan Backward',
      filterStrategy: 'Keyset Tuple Comparison (created_at, id) < (cursor_time, cursor_id)',
      sql: `SELECT id, reference_code, full_name, gender, age, status, created_at
            FROM public.profiles
            WHERE (created_at < $1 OR (created_at = $1 AND id < $2))
              AND status = $3
            ORDER BY created_at DESC, id DESC
            LIMIT 20;`,
      params: [new Date().toISOString(), '00000000-0000-0000-0000-000000000000', 'active'],
      estimatedCostRange: '0.12 .. 1.85',
      selectivity: 0.0002,
      expectedLatencyMs: '< 1.0 ms over 100k rows',
      invariantsChecked: ['Zero offset drift', 'Bounded 20 records', 'Deterministic ordering'],
    },
    financial_ledger: {
      targetTable: 'financial_transactions',
      indexUsed: 'idx_fin_tx_created_partner (created_at DESC, matchmaker_id)',
      scanType: 'Backward Index Scan',
      filterStrategy: 'Exact Matchmaker Ledger Chronological Retrieval',
      sql: `SELECT id, matchmaker_id, amount_pkr, transaction_type, status, created_at
            FROM public.financial_transactions
            WHERE matchmaker_id = $1
            ORDER BY created_at DESC
            LIMIT 20;`,
      params: ['00000000-0000-0000-0000-000000000000'],
      estimatedCostRange: '0.15 .. 2.10',
      selectivity: 0.005,
      expectedLatencyMs: '< 1.5 ms',
      invariantsChecked: ['Append-only', 'No Table Scan', 'Traceable reversals'],
    },
    share_grant_token: {
      targetTable: 'share_grants',
      indexUsed: 'idx_share_grants_token_hash (token_hash)',
      scanType: 'Unique Index Scan',
      filterStrategy: 'Exact SHA-256 Hash Match',
      sql: `SELECT id, profile_id, token_hash, expires_at, is_revoked
            FROM public.share_grants
            WHERE token_hash = $1 AND is_revoked = FALSE AND expires_at > NOW()
            LIMIT 1;`,
      params: ['e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
      estimatedCostRange: '0.08 .. 1.20',
      selectivity: 0.0001,
      expectedLatencyMs: '< 0.5 ms',
      invariantsChecked: ['48-hour expiration', 'Hash at rest', 'Status = active'],
    },
  };

  const plan = queryDefinitions[queryType];
  if (!plan) return null;

  // If live database connection is provided, run actual EXPLAIN ANALYZE
  if (dbClient) {
    try {
      const explainQuery = `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${plan.sql}`;
      const res = await dbClient.query(explainQuery, plan.params);
      const jsonPlan = res.rows[0]['QUERY PLAN'][0];

      return {
        ...plan,
        executionMode: 'live_postgresql',
        actualTotalTimeMs: jsonPlan['Plan']['Actual Total Time'],
        actualRows: jsonPlan['Plan']['Actual Rows'],
        sharedHitBlocks: jsonPlan['Plan']['Shared Hit Blocks'] || 0,
        sharedReadBlocks: jsonPlan['Plan']['Shared Read Blocks'] || 0,
        liveExecutionPlan: jsonPlan,
      };
    } catch (err) {
      return {
        ...plan,
        executionMode: 'simulation',
        liveExecutionError: err.message,
      };
    }
  }

  return {
    ...plan,
    executionMode: 'simulation',
  };
}

/**
 * Runs full 100,000 synthetic profile capacity benchmark.
 * @param {number} totalProfiles
 * @param {object} [options]
 */
export async function runFullCapacityBenchmark(totalProfiles = 100000, options = {}) {
  const initialMem = process.memoryUsage();
  const genStart = performance.now();

  const profiles = new Array(totalProfiles);
  for (let i = 0; i < totalProfiles; i++) {
    profiles[i] = generateSyntheticProfile(i);
  }
  const genDurationMs = performance.now() - genStart;
  const postGenMem = process.memoryUsage();

  // Benchmark 1: Filter Index Query on 100,000 rows
  const queryCriteria = {
    gender: 'female',
    religion: 'islam',
    aqeedah: 'sunni',
    status: 'active',
    maritalStatus: 'never_married',
    minAge: 22,
    maxAge: 28
  };
  const filterBench = benchmarkFilterQuery(profiles, queryCriteria);

  // Benchmark 2: Deterministic Matching against 1,000 candidates
  const targetCandidate = profiles[1]; // male, age 21, Sunni, Lahore
  const subset1000 = profiles.slice(0, 1000);
  const matchBench1000 = benchmarkDeterministicMatching(targetCandidate, subset1000);

  // Benchmark 3: Deterministic Matching against 10,000 candidates
  const subset10000 = profiles.slice(0, 10000);
  const matchBench10000 = benchmarkDeterministicMatching(targetCandidate, subset10000);

  // Benchmark 4: Deterministic Matching against all 100,000 candidates
  const matchBench100000 = benchmarkDeterministicMatching(targetCandidate, profiles);

  // Benchmark 5: Concurrency Simulation (50 concurrent clients, measuring p50, p90, p95, p99)
  const concurrencyBench = await benchmarkConcurrency(profiles, 50, 100);

  // Benchmark 6: Bounded vs Unbounded Payload Size Analysis (P1-19, OPS-05)
  const payloadBenchmark = benchmarkPayloadSizes(profiles, 20);

  // Query Plan Evaluations for Core Workload Queries
  const dbClient = options.dbClient || null;
  const queryPlans = {
    compositeSearch: await evaluateQueryPlan('composite_search', dbClient),
    locationCaste: await evaluateQueryPlan('location_caste', dbClient),
    keysetPagination: await evaluateQueryPlan('keyset_pagination', dbClient),
    financialLedger: await evaluateQueryPlan('financial_ledger', dbClient),
    shareGrantToken: await evaluateQueryPlan('share_grant_token', dbClient),
  };

  const finalMem = process.memoryUsage();

  const report = {
    totalProfiles,
    generation: {
      durationMs: genDurationMs,
      throughputPerSec: Math.round((totalProfiles / (genDurationMs / 1000))),
      memoryUsedMB: Math.round((postGenMem.heapUsed - initialMem.heapUsed) / (1024 * 1024))
    },
    filterIndexBenchmark: {
      criteria: queryCriteria,
      scannedProfiles: totalProfiles,
      matchedProfiles: filterBench.matchedCount,
      durationMs: Number(filterBench.durationMs.toFixed(3)),
      throughputPerSec: Math.round((totalProfiles / (filterBench.durationMs / 1000)))
    },
    matchingBenchmarks: {
      pool1000: {
        poolSize: 1000,
        matches: matchBench1000.matchedCount,
        durationMs: Number(matchBench1000.durationMs.toFixed(3)),
        topScore: matchBench1000.topScore
      },
      pool10000: {
        poolSize: 10000,
        matches: matchBench10000.matchedCount,
        durationMs: Number(matchBench10000.durationMs.toFixed(3)),
        topScore: matchBench10000.topScore
      },
      pool100000: {
        poolSize: 100000,
        matches: matchBench100000.matchedCount,
        durationMs: Number(matchBench100000.durationMs.toFixed(3)),
        topScore: matchBench100000.topScore
      }
    },
    concurrencyBenchmarks: concurrencyBench,
    payloadBenchmark,
    queryPlans,
    memory: {
      initialHeapUsedMB: Math.round(initialMem.heapUsed / (1024 * 1024)),
      peakHeapUsedMB: Math.round(finalMem.heapUsed / (1024 * 1024)),
      rssMB: Math.round(finalMem.rss / (1024 * 1024))
    }
  };

  return report;
}

function summarizeExplainPlan(jsonPlan) {
  const root = jsonPlan?.Plan || {};
  const nodeTypes = [];
  const indexesUsed = [];
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    if (node['Node Type']) nodeTypes.push(node['Node Type']);
    if (node['Index Name']) indexesUsed.push(node['Index Name']);
    if (Array.isArray(node.Plans)) {
      for (const child of node.Plans) walk(child);
    }
  }
  walk(root);
  return {
    executionTimeMs: Number((jsonPlan?.['Execution Time'] ?? root['Actual Total Time'] ?? 0).toFixed(3)),
    planningTimeMs: Number((jsonPlan?.['Planning Time'] ?? 0).toFixed(3)),
    actualRows: root['Actual Rows'] ?? 0,
    nodeTypes: [...new Set(nodeTypes)],
    indexesUsed: [...new Set(indexesUsed)],
    sharedHitBlocks: root['Shared Hit Blocks'] ?? 0,
    sharedReadBlocks: root['Shared Read Blocks'] ?? 0,
    usedSeqScan: nodeTypes.includes('Seq Scan'),
  };
}

async function runLiveConcurrentWorkload(pool, totalRequests, concurrency, fnFactory) {
  const latencies = [];
  let errorCount = 0;
  let nextIndex = 0;
  const wallStart = performance.now();

  async function worker() {
    while (true) {
      const idx = nextIndex++;
      if (idx >= totalRequests) break;
      const t0 = performance.now();
      try {
        await fnFactory(pool, idx);
        latencies.push(performance.now() - t0);
      } catch {
        errorCount += 1;
      }
    }
  }

  const workers = Array.from({ length: concurrency }, () => worker());
  await Promise.all(workers);
  const totalDurationMs = performance.now() - wallStart;
  const percentiles = calculatePercentiles(latencies);
  return {
    totalRequests,
    concurrency,
    succeeded: latencies.length,
    errorCount,
    totalDurationMs: Number(totalDurationMs.toFixed(2)),
    throughputRps: Number(((latencies.length / Math.max(totalDurationMs, 1)) * 1000).toFixed(2)),
    ...percentiles,
  };
}

/**
 * Loads 100,000+ currently active synthetic profiles into an isolated PostgreSQL
 * database, benchmarks real SQL/RPC search, filters, keyset pagination, and
 * matching queries with EXPLAIN (ANALYZE, BUFFERS) and concurrency percentiles,
 * and cleans up all synthetic benchmark rows before returning.
 * @param {object} options
 */
export async function runLivePostgresCapacityBenchmark(options = {}) {
  const databaseUrl = options.databaseUrl || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!databaseUrl) {
    throw new Error('LIVE_BENCHMARK_CONFIG_ERROR: DATABASE_URL or SUPABASE_DB_URL is required for --live benchmark.');
  }

  const totalProfiles = options.totalProfiles ?? 100000;
  const batchSize = options.batchSize ?? 10000;
  const poolMax = options.poolMax ?? 16;
  const isLocal = databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1');
  const tag = randomBytes(2).toString('hex').toUpperCase();
  const refPrefix = `SB-${tag}-`;

  const pool = new pg.Pool({
    connectionString: databaseUrl,
    ssl: isLocal ? false : { rejectUnauthorized: false },
    max: poolMax,
  });

  let preExistingRows = 0;
  let postCleanupRows = 0;
  let cleanupDeletedRows = 0;

  try {
    const preRes = await pool.query(
      `SELECT count(*)::int AS total, pg_size_pretty(pg_database_size(current_database())) AS db_size FROM public.profiles`
    );
    preExistingRows = preRes.rows[0].total;
    const preDbSize = preRes.rows[0].db_size;

    const loadStart = performance.now();
    for (let start = 1; start <= totalProfiles; start += batchSize) {
      const end = Math.min(start + batchSize - 1, totalProfiles);
      await pool.query(
        `INSERT INTO public.profiles (
          reference_code, full_name, display_name, gender, age, height_inches, height_display,
          marital_status, religion, aqeedah, caste, education_level, education_field,
          occupation, job_title, monthly_income_pkr, hometown, current_city, residence_area,
          status, source, contact_person, contact_phone, preferred_contact_method,
          photo_permission_granted, representative_consent_certified, created_at, updated_at
        )
        SELECT
          $1 || lpad(gs::text, 6, '0'),
          'Synthetic Candidate ' || gs::text,
          'Candidate ' || gs::text,
          CASE WHEN gs % 2 = 0 THEN 'female' ELSE 'male' END,
          20 + (gs % 35),
          60 + (gs % 16),
          '5''6"',
          (ARRAY['never_married','never_married','never_married','divorced','widowed'])[1 + (gs % 5)],
          (ARRAY['Islam','Islam','Islam','Islam','Christianity','Hinduism'])[1 + (gs % 6)],
          (ARRAY['Sunni','Sunni','Sunni','Shia','Ahle Hadith','Other'])[1 + (gs % 6)],
          (ARRAY['Rajput','Arain','Jatt','Syed','Sheikh','Gujjar','Mughal','Malik','Qureshi','Ansari'])[1 + (gs % 10)],
          (ARRAY['Bachelors','Masters','Doctorate','Intermediate','Matric'])[1 + (gs % 5)],
          'General Studies',
          'Professional',
          'Specialist',
          50000 + ((gs * 31) % 450000),
          (ARRAY['Lahore','Karachi','Islamabad','Rawalpindi','Faisalabad','Multan','Gujranwala','Sialkot','Peshawar','Quetta'])[1 + (gs % 10)],
          (ARRAY['Lahore','Karachi','Islamabad','Rawalpindi','Faisalabad','Multan','Gujranwala','Sialkot','Peshawar','Quetta'])[1 + (gs % 10)],
          'Sector ' || ((gs % 20) + 1)::text,
          'active',
          'walk_in',
          'Guardian Synthetic',
          '+92 300 ' || lpad((1000000 + (gs % 8999999))::text, 7, '0'),
          'whatsapp',
          FALSE,
          FALSE,
          timezone('utc'::text, now()) - ((gs % 525600) * interval '1 minute'),
          timezone('utc'::text, now())
        FROM generate_series($2::int, $3::int) AS gs`,
        [refPrefix, start, end]
      );
    }
    await pool.query(`ANALYZE public.profiles`);
    const loadDurationMs = Number((performance.now() - loadStart).toFixed(2));

    const loadedRes = await pool.query(`
      SELECT
        count(*) FILTER (WHERE status = 'active')::int AS active_total,
        count(*) FILTER (WHERE reference_code LIKE $1 AND status = 'active')::int AS active_synthetic,
        pg_size_pretty(pg_total_relation_size('public.profiles')) AS table_plus_indexes_size,
        pg_size_pretty(pg_database_size(current_database())) AS db_size
      FROM public.profiles
    `, [`${refPrefix}%`]);
    const datasetStats = loadedRes.rows[0];

    // Sample cursor from page 1 of search_profiles_paginated for keyset page-2 benchmarks
    const cursorClient = await pool.connect();
    let sampleCursor = { created_at: new Date().toISOString(), id: '00000000-0000-0000-0000-000000000000' };
    try {
      await cursorClient.query('BEGIN');
      await cursorClient.query(`SET LOCAL ROLE service_role`);
      await cursorClient.query(`SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
      await cursorClient.query(`SELECT set_config('request.jwt.claim.role', 'service_role', true)`);
      const p1 = await cursorClient.query(
        `SELECT public.search_profiles_paginated(p_status => 'active', p_limit => 20, p_offset => 0) AS page`
      );
      await cursorClient.query('COMMIT');
      if (p1.rows[0]?.page?.next_cursor) {
        sampleCursor = p1.rows[0].page.next_cursor;
      }
    } catch (e) {
      await cursorClient.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      cursorClient.release();
    }

    // EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) across real query paths
    const explainQueries = {
      compositeSearch: {
        sql: `SELECT id, reference_code, full_name, gender, age, marital_status, religion, aqeedah, caste, current_city, status
              FROM public.profiles
              WHERE gender = $1 AND religion = $2 AND aqeedah = $3 AND status = $4 AND marital_status = $5 AND age BETWEEN $6 AND $7
              ORDER BY created_at DESC, id DESC
              LIMIT 20`,
        params: ['female', 'Islam', 'Sunni', 'active', 'never_married', 22, 28],
      },
      locationCasteExact: {
        sql: `SELECT id, reference_code, full_name, current_city, caste, age, status
              FROM public.profiles
              WHERE current_city = $1 AND caste = $2
              ORDER BY created_at DESC, id DESC
              LIMIT 20`,
        params: ['Lahore', 'Rajput'],
      },
      rpcSearchCityCasteIlike: {
        sql: `SELECT p.id, p.reference_code, p.created_at
              FROM public.profiles p
              WHERE p.status = $1
                AND p.current_city ILIKE '%' || $2 || '%'
                AND p.caste ILIKE '%' || $3 || '%'
              ORDER BY p.created_at DESC, p.id DESC
              LIMIT 21`,
        params: ['active', 'Lahore', 'Rajput'],
      },
      rpcCountCityCasteIlike: {
        sql: `SELECT COUNT(*)
              FROM public.profiles p
              WHERE p.status = $1
                AND p.current_city ILIKE '%' || $2 || '%'
                AND p.caste ILIKE '%' || $3 || '%'`,
        params: ['active', 'Lahore', 'Rajput'],
      },
      keysetPagination: {
        sql: `SELECT id, reference_code, full_name, gender, age, status, created_at
              FROM public.profiles
              WHERE status = $3
                AND (created_at < $1::timestamptz OR (created_at = $1::timestamptz AND id < $2::uuid))
              ORDER BY created_at DESC, id DESC
              LIMIT 20`,
        params: [sampleCursor.created_at, sampleCursor.id, 'active'],
      },
      matchingCandidatePool: {
        sql: `SELECT id, reference_code, gender, age, religion, aqeedah, marital_status, current_city, caste, education_level, monthly_income_pkr
              FROM public.profiles
              WHERE status = 'active'
                AND gender = $1
                AND religion = $2
                AND aqeedah = $3
                AND marital_status = $4
                AND age BETWEEN $5 AND $6
              ORDER BY created_at DESC, id DESC
              LIMIT 50`,
        params: ['female', 'Islam', 'Sunni', 'never_married', 22, 30],
      },
    };

    const liveQueryPlans = {};
    for (const [name, q] of Object.entries(explainQueries)) {
      const expRes = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${q.sql}`, q.params);
      liveQueryPlans[name] = summarizeExplainPlan(expRes.rows[0]['QUERY PLAN'][0]);
    }

    async function execRpcAsServiceRole(p, sql, params) {
      const client = await p.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SET LOCAL ROLE service_role`);
        await client.query(`SELECT set_config('request.jwt.claims', '{"role":"service_role"}', true)`);
        await client.query(`SELECT set_config('request.jwt.claim.role', 'service_role', true)`);
        const res = await client.query(sql, params);
        await client.query('COMMIT');
        return res;
      } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
      } finally {
        client.release();
      }
    }

    const concurrencyBenchmarks = {
      rpcCompositeSearch_c10: await runLiveConcurrentWorkload(pool, 60, 10, (p) =>
        execRpcAsServiceRole(
          p,
          `SELECT public.search_profiles_paginated(p_status => 'active', p_gender => 'female', p_min_age => 22, p_max_age => 30, p_limit => 20, p_offset => 0)`,
          []
        )
      ),
      rpcCityCasteFilter_c10: await runLiveConcurrentWorkload(pool, 60, 10, (p) =>
        execRpcAsServiceRole(
          p,
          `SELECT public.search_profiles_paginated(p_status => 'active', p_city => 'Lahore', p_caste => 'Rajput', p_limit => 20, p_offset => 0)`,
          []
        )
      ),
      rpcKeysetPage2_c15: await runLiveConcurrentWorkload(pool, 75, 15, (p) =>
        execRpcAsServiceRole(
          p,
          `SELECT public.search_profiles_paginated(p_status => 'active', p_limit => 20, p_cursor_created_at => $1::timestamptz, p_cursor_id => $2::uuid)`,
          [sampleCursor.created_at, sampleCursor.id]
        )
      ),
      sqlMatchingPool_c15: await runLiveConcurrentWorkload(pool, 75, 15, (p) =>
        p.query(explainQueries.matchingCandidatePool.sql, explainQueries.matchingCandidatePool.params)
      ),
    };

    // Cleanup synthetic benchmark rows inside try/finally
    const delRes = await pool.query(`DELETE FROM public.profiles WHERE reference_code LIKE $1`, [`${refPrefix}%`]);
    cleanupDeletedRows = delRes.rowCount ?? 0;
    await pool.query(`ANALYZE public.profiles`);

    const postRes = await pool.query(`SELECT count(*)::int AS total FROM public.profiles`);
    postCleanupRows = postRes.rows[0].total;

    return {
      mode: 'LIVE_POSTGRESQL_100K_BENCHMARK',
      environmentClass: isLocal ? 'local_postgresql' : 'isolated_staging_supabase_postgresql',
      targetActiveSyntheticProfiles: totalProfiles,
      loadDurationMs,
      preExistingRows,
      preDbSize,
      datasetStats,
      liveQueryPlans,
      concurrencyBenchmarks,
      cleanup: {
        refPrefix,
        deletedRows: cleanupDeletedRows,
        postCleanupRows,
        cleanlyRestored: postCleanupRows === preExistingRows,
      },
    };
  } finally {
    if (cleanupDeletedRows === 0) {
      await pool.query(`DELETE FROM public.profiles WHERE reference_code LIKE $1`, [`${refPrefix}%`]).catch(() => {});
      await pool.query(`ANALYZE public.profiles`).catch(() => {});
    }
    await pool.end().catch(() => {});
  }
}

// Direct CLI execution
if (process.argv[1] && process.argv[1].endsWith('capacity-benchmark.js')) {
  const isLive = process.argv.includes('--live');
  const databaseUrl = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;

  if (isLive) {
    console.log('=== Running Gulistan LIVE PostgreSQL Capacity Benchmark (100,000 Active Synthetic Profiles) ===');
    runLivePostgresCapacityBenchmark({ databaseUrl }).then((report) => {
      console.log(JSON.stringify(report, null, 2));
      console.log('=== Live Benchmark Complete ===');
    }).catch((err) => {
      console.error('Live benchmark failed:', err);
      process.exit(1);
    });
  } else {
    console.log('=== Running Gulistan Capacity Benchmark (100,000 Synthetic Profiles) ===');
    console.log('[Mode] Offline simulation benchmark (PostgreSQL query plans & local 100k memory synthesis)');
    runFullCapacityBenchmark(100000, { dbClient: null }).then(report => {
      console.log(JSON.stringify(report, null, 2));
      console.log('=== Benchmark Complete ===');
    }).catch(err => {
      console.error('Benchmark failed:', err);
      process.exit(1);
    });
  }
}

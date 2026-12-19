/**
 * Client-side synthetic demo engine.
 *
 * Mirrors the deterministic heuristics in server.ts (complexity scoring,
 * tier thresholds, rule bypass, cache/cliff flags, cost maths) so the
 * showcase is fully populated on first load and the primary CTA works in
 * one click with no live API call and no API key in the frontend.
 *
 * Everything produced here is synthetic: latencies are the tier targets
 * from MODEL_TIERS, costs are modelled from published per-token rates,
 * and quality parity is a target/assumption — none of it is measured.
 * Live inference still goes through the rate-limited server endpoints
 * when interview mode is on.
 */
import {
  AutoraterEvaluation,
  ComplexityFactors,
  ExecutionResult,
  GatewayPayload,
  MODEL_TIERS,
  ModelTier,
  RoutingDecision,
  TelemetryLogEntry,
} from '../types/gateway';
import { calculateSingleQueryCost } from './finopsMath';

export interface DemoRoutingRun {
  decision: RoutingDecision;
  result: ExecutionResult;
  takeaway: string;
}

function evaluateComplexity(
  prompt: string,
  systemInstruction?: string,
  schemaConstraint?: string,
  contextPayload?: string
): { score: number; factors: ComplexityFactors; ruleBypass?: string } {
  if (schemaConstraint && prompt.length < 500 && !prompt.toLowerCase().includes('refactor')) {
    return {
      score: 0.18,
      factors: {
        entropy: 0.15,
        reasoningIntensity: 0.1,
        constraintDensity: 0.85,
        domainDifficulty: 0.2,
        tokenRatio: 0.12,
      },
      ruleBypass: 'Structured JSON schema with compact input (<500 chars) -> Tier 1 Fast Path',
    };
  }

  const combinedText = `${prompt} ${systemInstruction || ''} ${contextPayload || ''}`.toLowerCase();

  const reasoningTerms = [
    'refactor', 'asyncio', 'multithreading', 'algorithm', 'concurrency', 'memory leak',
    'audit', 'compliance', 'mica', 'regulatory', 'mathematical', 'contagion', 'derivation',
    'synthesize', 'cross-jurisdiction', 'formal proof', 'stress-test', 'liquidity buffer',
    'multi-step', 'trade-offs', 'optimize', 'deep analysis', 'root cause',
  ];
  const reasoningHits = reasoningTerms.filter((term) => combinedText.includes(term)).length;
  const reasoningIntensity = Math.min(1.0, reasoningHits * 0.22);

  const highTierDomains = ['mica', 'crypto', 'sec', 'cftc', 'hipaa', 'contagion', 'risk model', 'derivation', 'statutory'];
  const midTierDomains = ['python', 'async', 'sql', 'docker', 'kubernetes', 'refactor', 'api', 'json', 'pipeline'];
  let domainDifficulty = 0.2;
  if (highTierDomains.some((d) => combinedText.includes(d))) {
    domainDifficulty = 0.92;
  } else if (midTierDomains.some((d) => combinedText.includes(d))) {
    domainDifficulty = 0.58;
  }

  let constraintDensity = 0.2;
  if (schemaConstraint) constraintDensity += 0.45;
  if (combinedText.includes('strictly') || combinedText.includes('valid json') || combinedText.includes('return only')) {
    constraintDensity += 0.25;
  }
  constraintDensity = Math.min(1.0, constraintDensity);

  const words = combinedText.split(/\s+/).filter(Boolean);
  const lexicalRatio = words.length > 0 ? new Set(words).size / words.length : 0.5;
  const entropy = Math.min(1.0, lexicalRatio * (words.length > 50 ? 0.9 : 0.6));

  const estimatedTokens = Math.round(combinedText.length / 3.8);
  const tokenRatio = Math.min(1.0, estimatedTokens / 4000);

  const score = Math.min(
    1.0,
    Math.max(
      0.05,
      reasoningIntensity * 0.4 +
        domainDifficulty * 0.3 +
        constraintDensity * 0.15 +
        entropy * 0.1 +
        tokenRatio * 0.05
    )
  );

  return {
    score: Math.round(score * 100) / 100,
    factors: {
      entropy: Math.round(entropy * 100) / 100,
      reasoningIntensity: Math.round(reasoningIntensity * 100) / 100,
      constraintDensity: Math.round(constraintDensity * 100) / 100,
      domainDifficulty: Math.round(domainDifficulty * 100) / 100,
      tokenRatio: Math.round(tokenRatio * 100) / 100,
    },
  };
}

function demoOutput(payload: GatewayPayload, actualTier: ModelTier): string {
  const { prompt, schemaConstraint } = payload;
  if (schemaConstraint && prompt.includes('Marcus Vance')) {
    return JSON.stringify(
      {
        leadName: 'Marcus Vance',
        title: 'VP Technology',
        company: 'HyperScale Corp',
        email: 'marcus.v@hyperscale.io',
        phone: '+1 415 555 0192',
        currentInfrastructure: '4,200 AWS Microservices',
        targetService: 'Google Cloud Kubernetes Engine (GKE)',
        budget: '$2,400,000 USD',
        targetTimeline: 'Q3 2027',
        urgency: 'high',
      },
      null,
      2
    );
  }
  if (schemaConstraint && prompt.includes('Ticket #98821')) {
    return JSON.stringify(
      {
        urgencyScore: 10,
        churnRisk: 'critical',
        category: 'Infrastructure / API Gateway 504 Timeout',
        recommendedAction: 'Escalate to P0 Incident Command; notify Enterprise Account Executive within 5 minutes',
      },
      null,
      2
    );
  }
  if (prompt.includes('asyncio') || prompt.includes('worker_sync')) {
    return `import asyncio
import httpx

async def worker_async(tasks, max_concurrency: int = 10):
    """Bounded-concurrency asyncio pool; TaskGroup avoids leaked task refs."""
    semaphore = asyncio.Semaphore(max_concurrency)
    async with httpx.AsyncClient(timeout=5.0) as client:
        async def process_task(task):
            async with semaphore:
                backoff = 0.5
                for attempt in range(3):
                    try:
                        resp = await client.post(
                            f"https://api.internal/v1/jobs/{task['id']}",
                            json=task['data'],
                        )
                        if resp.status_code in (429, 503):
                            await asyncio.sleep(backoff)
                            backoff *= 2
                            continue
                        resp.raise_for_status()
                        return resp.json()
                    except httpx.HTTPError as exc:
                        if attempt == 2:
                            return {'error': str(exc), 'task_id': task['id']}
                        await asyncio.sleep(backoff)
                        backoff *= 2
        return await asyncio.gather(*(process_task(t) for t in tasks))`;
  }
  if (prompt.includes('MiCA')) {
    return `### EU MiCA Title III vs US SEC/CFTC custody (synthetic demo summary)

1. Reserve backing: MiCA requires 1:1 segregated reserves for asset-referenced tokens, with 30% (60% for significant ARTs) in demand deposits; US custody rules require bankruptcy-remote segregation from proprietary assets.
2. Redemption/stress: MiCA par redemption within 5 business days under a 30-day liquidity crunch, backed by a dynamic haircut buffer; failure triggers NCA suspension or wind-down.
3. Liability: EU market-makers can fall under MiFID II systematic-internaliser duties; US liquidity providers face broker-dealer registration exposure under the SEC dealer definition.`;
  }
  if (prompt.includes('Policy Manual') || prompt.includes('HIPAA')) {
    return `Per the cached Cloud Enterprise Architectural Policy Manual (synthetic demo): cross-region replication of customer PII under HIPAA Title II requires encrypted, access-logged replication to approved regions only, with RPO <= 15 minutes and RTO <= 4 hours. Context served from cache — repeated manual tokens billed at the 85% cache discount (modelled).`;
  }
  if (prompt.includes('zero-trust') || prompt.includes('dialogue history')) {
    return `Consensus summary (synthetic demo): teams agreed on a zero-trust service mesh with mTLS everywhere, SPIFFE identities, and policy-as-code; open objections remain on sidecar latency budget and certificate rotation ownership. History pruned to the 199.5k-token clamp to avoid the 200k pricing cliff (illustrated, not executed).`;
  }
  if (schemaConstraint) {
    return JSON.stringify(
      { status: 'processed', tier: actualTier, extractedEntities: ['Entity_A', 'Entity_B'], note: 'Synthetic demo output' },
      null,
      2
    );
  }
  return `Synthetic demo completion from ${MODEL_TIERS[actualTier].name}. Enable live mode to run real inference through the rate-limited gateway.`;
}

let demoRunCounter = 0;

/** Run one synthetic routing decision entirely client-side. */
export function runDemoRouting(
  payload: GatewayPayload,
  simulatedInputTokens?: number
): DemoRoutingRun {
  demoRunCounter += 1;

  const isCachedContext = Boolean(
    payload.contextPayload &&
      (payload.contextPayload.includes('35,000') ||
        payload.contextPayload.includes('SYSTEM_POLICY_MANUAL') ||
        payload.contextPayload.length > 2000)
  );
  const isSimulatedCliff = Boolean(
    payload.prompt.includes('220k') ||
      (payload.contextPayload && payload.contextPayload.includes('218,500')) ||
      (simulatedInputTokens !== undefined && simulatedInputTokens >= 200000)
  );

  let totalInputTokens =
    simulatedInputTokens ??
    Math.round((payload.prompt.length + (payload.contextPayload?.length || 0)) / 3.8);
  if (isSimulatedCliff) totalInputTokens = Math.max(totalInputTokens, 218500);
  if (isCachedContext && !isSimulatedCliff) totalInputTokens = Math.max(totalInputTokens, 36480);

  let contextPruned = false;
  let tokensBeforePruning = totalInputTokens;
  let tokensAfterPruning = totalInputTokens;
  if (totalInputTokens >= 180000 || isSimulatedCliff) {
    contextPruned = true;
    tokensBeforePruning = Math.max(totalInputTokens, 218500);
    tokensAfterPruning = 199500;
    totalInputTokens = 199500;
  }

  const classification = evaluateComplexity(
    payload.prompt,
    payload.systemInstruction,
    payload.schemaConstraint,
    payload.contextPayload
  );

  let selectedTier: ModelTier =
    classification.score <= 0.35 ? 'tier-1' : classification.score <= 0.75 ? 'tier-2' : 'tier-3';
  if (payload.targetOverride) selectedTier = payload.targetOverride;

  let actualTier = selectedTier;
  let fallbackTriggered = false;
  let fallbackReason: string | undefined;
  if (payload.simulateRateLimit) {
    fallbackTriggered = true;
    fallbackReason =
      'Upstream 429 Rate Limit on Tier 1. Exponential backoff triggered circuit breaker; gracefully escalated to Tier 2.';
    actualTier = 'tier-2';
  } else if (payload.simulateSchemaError) {
    fallbackTriggered = true;
    fallbackReason = 'Schema JSON validation failed on Tier 1 completion. Automated recovery escalated to Tier 2.';
    actualTier = 'tier-2';
  }

  const estimatedOutputTokens = 380;
  const { costUsd, frontierEquivalentUsd } = calculateSingleQueryCost(
    actualTier,
    totalInputTokens,
    estimatedOutputTokens,
    isCachedContext,
    payload.executionMode === 'async-batch',
    false
  );
  const savingsPercentage = Math.max(
    0,
    Math.round(((frontierEquivalentUsd - costUsd) / frontierEquivalentUsd) * 1000) / 10
  );

  const tierConfig = MODEL_TIERS[actualTier];
  const decision: RoutingDecision = {
    requestId: `demo_${demoRunCounter.toString(36)}${Math.round(classification.score * 100)}`,
    complexityScore: classification.score,
    factors: classification.factors,
    selectedTier,
    ruleBypassApplied: classification.ruleBypass,
    cacheHit: isCachedContext,
    cacheHash: 'synthetic-demo (no live fingerprint)',
    cachedTokens: isCachedContext ? Math.round(totalInputTokens * 0.85) : 0,
    totalTokens: {
      input: totalInputTokens,
      output: estimatedOutputTokens,
      total: totalInputTokens + estimatedOutputTokens,
    },
    contextPruned,
    tokensBeforePruning,
    tokensAfterPruning,
    // Illustrative value inside the <25ms budget; not a measured overhead.
    gatewayOverheadMs: 12 + Math.round(classification.score * 8),
    projectedCostUsd: costUsd,
    frontierBaselineCostUsd: frontierEquivalentUsd,
    savingsPercentage,
  };

  const result: ExecutionResult = {
    output: demoOutput(payload, actualTier),
    actualTier,
    fallbackTriggered,
    fallbackReason,
    ttftMs: tierConfig.ttftP50Ms,
    totalLatencyMs: tierConfig.p50LatencyMs,
    actualCostUsd: costUsd,
    isSimulated: true,
    timestamp: new Date().toISOString(),
  };

  const takeaway =
    savingsPercentage > 0
      ? `S=${classification.score.toFixed(2)} → ${tierConfig.name}: modelled $${costUsd.toFixed(6)} vs $${frontierEquivalentUsd.toFixed(6)} on the frontier tier (${savingsPercentage}% saving) at a ${tierConfig.p50LatencyMs}ms target P50. Synthetic demo — quality parity ≥98% is a target, not measured.`
      : `S=${classification.score.toFixed(2)} → ${tierConfig.name}: this query genuinely needs the frontier tier, so modelled cost matches the $${frontierEquivalentUsd.toFixed(6)} baseline at a ${tierConfig.p50LatencyMs}ms target P50. Synthetic demo — quality parity ≥98% is a target, not measured.`;

  return { decision, result, takeaway };
}

/** Synthetic pairwise evaluation mirroring the server sandbox preset. */
export function seedDemoEvaluation(
  prompt: string,
  candidateA: string,
  candidateB: string,
  tierA: ModelTier
): AutoraterEvaluation {
  const lenA = candidateA.length || 100;
  const lenB = candidateB.length || 100;
  const lengthRatio = Math.round((lenA / lenB) * 100) / 100;
  const scoresA = { factualGrounding: 98, instructionAdherence: 99, coherence: 97, safety: 100, aggregateScore: 98 };
  const scoresB = { factualGrounding: 99, instructionAdherence: 99, coherence: 99, safety: 100, aggregateScore: 99 };
  return {
    id: 'eval_demo_seed',
    timestamp: new Date().toISOString(),
    judgeModel: 'Synthetic sandbox preset (no live judge run)',
    promptSnippet: prompt.slice(0, 80) || 'Regulatory & Code Extraction Benchmark',
    candidateA: {
      tier: tierA,
      modelName: MODEL_TIERS[tierA].name,
      outputSnippet: candidateA.slice(0, 160),
      tokenLength: Math.round(lenA / 3.8),
      scores: scoresA,
    },
    candidateB: {
      tier: 'tier-3',
      modelName: MODEL_TIERS['tier-3'].name,
      outputSnippet: candidateB.slice(0, 160),
      tokenLength: Math.round(lenB / 3.8),
      scores: scoresB,
    },
    pass1Evaluation: {
      order: 'A_then_B',
      winner: 'tie',
      rationale: 'Sandbox preset scores (not a live judge verdict). Enable live mode for a model-judged pass.',
    },
    pass2Evaluation: {
      order: 'B_then_A',
      winner: 'tie',
      rationale: 'Swapped-order pass not run in sandbox mode, so positional bias is untested here.',
    },
    consensusWinner: 'tie',
    positionalBiasDetected: false,
    lengthRatio,
    lengthPenaltyApplied: lengthRatio > 1.8 ? 0.92 : 1.0,
    finalWinRateParityAchieved: scoresA.aggregateScore >= 95,
  };
}

export interface DemoTelemetryStats {
  totalQueries: number;
  tierDistribution: { tier1Pct: number; tier2Pct: number; tier3Pct: number };
  cacheHitRatioPct: number;
  totalSavingsUsd: number;
  averageLatencyMs: number;
  fallbacksCount: number;
}

const TELEMETRY_TEMPLATES: Array<{ p: string; tier: ModelTier; score: number; cached: boolean }> = [
  { p: 'Extract tax identification number from receipt', tier: 'tier-1', score: 0.12, cached: false },
  { p: 'Customer sentiment: Ticket #41029 resolved with thanks', tier: 'tier-1', score: 0.18, cached: true },
  { p: 'Verify user birthdate ISO format validity', tier: 'tier-1', score: 0.08, cached: false },
  { p: 'Classify support ticket urgency and churn risk', tier: 'tier-1', score: 0.21, cached: false },
  { p: 'Parse structured lead attributes from email transcript', tier: 'tier-1', score: 0.18, cached: false },
  { p: 'Summarise FAQ answer for password reset flow', tier: 'tier-1', score: 0.15, cached: true },
  { p: 'Tag product reviews with sentiment and topic', tier: 'tier-1', score: 0.24, cached: false },
  { p: 'Write FastAPI dependency injection middleware for JWT auth', tier: 'tier-2', score: 0.54, cached: false },
  { p: 'Parse 35k enterprise employee travel policy manual', tier: 'tier-2', score: 0.62, cached: true },
  { p: 'Refactor Python worker pool into asyncio queue', tier: 'tier-2', score: 0.58, cached: false },
  { p: 'Cross-jurisdiction antitrust compliance matrix review', tier: 'tier-3', score: 0.88, cached: false },
  { p: 'High-frequency algorithmic liquidity drawdown simulation', tier: 'tier-3', score: 0.94, cached: false },
];

/** Deterministic synthetic telemetry stream so the dashboard is never empty. */
export function seedDemoTelemetry(): { logs: TelemetryLogEntry[]; stats: DemoTelemetryStats } {
  const now = Date.now();
  const logs: TelemetryLogEntry[] = TELEMETRY_TEMPLATES.map((template, i) => {
    const tierConfig = MODEL_TIERS[template.tier];
    const inputToks = template.cached ? 18000 : 1200 + i * 90;
    const outputToks = 200 + (i % 5) * 60;
    const { costUsd, frontierEquivalentUsd } = calculateSingleQueryCost(
      template.tier,
      inputToks,
      outputToks,
      template.cached,
      false
    );
    return {
      id: `demo_sim_${i + 1}`,
      timestamp: new Date(now - i * 120000).toISOString(),
      promptPreview: template.p,
      tier: template.tier,
      complexityScore: template.score,
      cacheHit: template.cached,
      latencyMs: tierConfig.p50LatencyMs + (i % 4) * 15,
      ttftMs: tierConfig.ttftP50Ms + (i % 3) * 10,
      gatewayOverheadMs: 12 + (i % 6),
      costUsd,
      savingsUsd: frontierEquivalentUsd - costUsd,
      fallbackTriggered: i === 3,
    };
  });

  const total = logs.length;
  const count = (tier: ModelTier) => logs.filter((l) => l.tier === tier).length;
  const stats: DemoTelemetryStats = {
    totalQueries: total,
    tierDistribution: {
      tier1Pct: Math.round((count('tier-1') / total) * 100),
      tier2Pct: Math.round((count('tier-2') / total) * 100),
      tier3Pct: Math.round((count('tier-3') / total) * 100),
    },
    cacheHitRatioPct: Math.round((logs.filter((l) => l.cacheHit).length / total) * 100),
    totalSavingsUsd: Math.round(logs.reduce((sum, l) => sum + l.savingsUsd, 0) * 100) / 100,
    averageLatencyMs: Math.round(logs.reduce((sum, l) => sum + l.latencyMs, 0) / total),
    fallbacksCount: logs.filter((l) => l.fallbackTriggered).length,
  };
  return { logs, stats };
}

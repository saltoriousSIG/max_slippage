import type { AppContext } from "../../runtime/context.js";
import type { CandleInterval } from "../../domain/types.js";
import { JOB_TYPES } from "../jobTypes.js";
import { addMs, fromNowMs, nowIso } from "../../utils/time.js";

const LAST_FETCH_KEY = "market_last_fetch_at";
const MAX_CANDLE_BATCH_LIMIT = 300;
const MAX_CANDLE_CHUNKS_PER_RUN = 4;

export async function handleFetchMarket(context: AppContext): Promise<void> {
  const now = nowIso();
  const quotes = await context.market.fetchQuotes(context.config.marketSymbols);

  if (quotes.length > 0) {
    context.contextCacheService.setMarketQuotes(quotes);
  }

  for (const symbol of context.config.marketSymbols) {
    await ingestSymbolCandles(context, symbol, now);
  }

  context.stateRepo.setString(LAST_FETCH_KEY, now);
  context.jobsRepo.enqueue(JOB_TYPES.INGEST_MARKET, fromNowMs(context.config.marketIntervalMs));
}

async function ingestSymbolCandles(
  context: AppContext,
  symbol: string,
  nowIsoTimestamp: string
): Promise<void> {
  const interval = context.config.marketCandleInterval;
  const intervalMs = candleIntervalMs(interval);
  const latestOpen = context.marketDataRepo.getLatestOpenTime(symbol, interval);

  let startTime = latestOpen
    ? addMs(latestOpen, intervalMs)
    : new Date(Date.now() - context.config.marketBackfillDays * 24 * 60 * 60 * 1000).toISOString();

  for (let chunk = 0; chunk < MAX_CANDLE_CHUNKS_PER_RUN; chunk += 1) {
    if (new Date(startTime).getTime() >= new Date(nowIsoTimestamp).getTime()) {
      return;
    }

    const candles = await context.market.fetchCandles({
      symbol,
      interval,
      startTime,
      endTime: nowIsoTimestamp,
      limit: MAX_CANDLE_BATCH_LIMIT
    });

    if (candles.length === 0) {
      return;
    }

    context.marketDataRepo.upsertCandles(candles);

    const last = candles[candles.length - 1];
    if (!last) {
      return;
    }

    const nextStartTime = addMs(last.openTime, intervalMs);
    if (nextStartTime === startTime) {
      return;
    }

    startTime = nextStartTime;
    if (candles.length < MAX_CANDLE_BATCH_LIMIT) {
      return;
    }
  }
}

function candleIntervalMs(interval: CandleInterval): number {
  switch (interval) {
    case "1m":
      return 60_000;
    case "5m":
      return 300_000;
    case "15m":
      return 900_000;
    case "1h":
      return 3_600_000;
    case "4h":
      return 14_400_000;
    case "1d":
      return 86_400_000;
    default:
      return 3_600_000;
  }
}

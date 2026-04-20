import type { MarketCandle, MarketQuote } from "../../../domain/types.js";
import { nowIso } from "../../../utils/time.js";
import type { CandleQuery, MarketDataProvider } from "./types.js";

const BASE_URL = "https://data-api.coindesk.com/index/cc/v1";
const DEFAULT_MARKET = "cadli";
const DEFAULT_LIMIT = 300;

interface CoinDeskLatestTickResponse {
  Data?: Record<string, CoinDeskLatestTickRow>;
  Err?: Record<string, unknown>;
}

interface CoinDeskLatestTickRow {
  INSTRUMENT?: string;
  VALUE?: number;
  CURRENT_HOUR_CHANGE_PERCENTAGE?: number;
  MOVING_24_HOUR_CHANGE_PERCENTAGE?: number;
  MOVING_24_HOUR_VOLUME?: number;
}

interface CoinDeskHistoricalResponse {
  Data?: CoinDeskHistoricalRow[];
  Err?: Record<string, unknown>;
}

interface CoinDeskHistoricalRow {
  TIMESTAMP?: number;
  OPEN?: number;
  HIGH?: number;
  LOW?: number;
  CLOSE?: number;
  VOLUME?: number;
  QUOTE_VOLUME?: number;
  TOTAL_INDEX_UPDATES?: number;
}

interface ResolutionPlan {
  path: "historical/minutes" | "historical/hours" | "historical/days";
  aggregate: number;
  intervalMs: number;
}

export class CoinDeskMarketDataProvider implements MarketDataProvider {
  readonly name = "coindesk";

  async fetchQuotes(symbols: string[]): Promise<MarketQuote[]> {
    const normalizedSymbols = [...new Set(symbols.map((symbol) => symbol.toUpperCase()))];
    if (normalizedSymbols.length === 0) {
      return [];
    }

    const instruments = normalizedSymbols.map((symbol) => toCoinDeskInstrument(symbol));
    const url = new URL(`${BASE_URL}/latest/tick`);
    url.searchParams.set("market", DEFAULT_MARKET);
    url.searchParams.set("instruments", instruments.join(","));

    try {
      const response = await fetch(url.toString());
      if (!response.ok) {
        return [];
      }

      const payload = (await response.json()) as CoinDeskLatestTickResponse;
      if (hasApiError(payload.Err)) {
        return [];
      }

      const data = payload.Data ?? {};
      const quotes: MarketQuote[] = [];

      for (const symbol of normalizedSymbols) {
        const instrument = toCoinDeskInstrument(symbol);
        const row =
          data[instrument] ??
          Object.values(data).find((entry) => entry?.INSTRUMENT?.toUpperCase() === instrument);

        const priceUsd = toFiniteNumber(row?.VALUE);
        if (priceUsd === null) {
          continue;
        }

        quotes.push({
          symbol,
          priceUsd,
          change1hPct: toFiniteNumber(row?.CURRENT_HOUR_CHANGE_PERCENTAGE),
          change24hPct: toFiniteNumber(row?.MOVING_24_HOUR_CHANGE_PERCENTAGE),
          volume24h: toFiniteNumber(row?.MOVING_24_HOUR_VOLUME),
          marketCap: null,
          source: this.name,
          rawJson: JSON.stringify(row),
          fetchedAt: nowIso()
        });
      }

      return quotes;
    } catch {
      return [];
    }
  }

  async fetchCandles(query: CandleQuery): Promise<MarketCandle[]> {
    const resolutionPlan = getResolutionPlan(query.interval);
    if (!resolutionPlan) {
      return [];
    }

    const startMs = new Date(query.startTime).getTime();
    const endMs = new Date(query.endTime).getTime();
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
      return [];
    }

    const limit = Math.max(1, Math.floor(query.limit ?? DEFAULT_LIMIT));
    const rangeEndMs = Math.min(endMs, startMs + limit * resolutionPlan.intervalMs);

    const url = new URL(`${BASE_URL}/${resolutionPlan.path}`);
    url.searchParams.set("market", DEFAULT_MARKET);
    url.searchParams.set("instrument", toCoinDeskInstrument(query.symbol.toUpperCase()));
    url.searchParams.set("aggregate", resolutionPlan.aggregate.toString());
    url.searchParams.set("limit", limit.toString());
    url.searchParams.set("to_ts", Math.floor(rangeEndMs / 1000).toString());

    try {
      const response = await fetch(url.toString());
      if (!response.ok) {
        return [];
      }

      const payload = (await response.json()) as CoinDeskHistoricalResponse;
      if (hasApiError(payload.Err)) {
        return [];
      }

      const candles = (payload.Data ?? [])
        .map((row) => mapCandleRow(row, query.symbol.toUpperCase(), query.interval, resolutionPlan.intervalMs))
        .filter((candle): candle is MarketCandle => candle !== null)
        .filter((candle) => {
          const openTimeMs = new Date(candle.openTime).getTime();
          return openTimeMs >= startMs && openTimeMs <= endMs;
        })
        .sort((a, b) => new Date(a.openTime).getTime() - new Date(b.openTime).getTime());

      return candles.slice(0, limit);
    } catch {
      return [];
    }
  }
}

function getResolutionPlan(interval: CandleQuery["interval"]): ResolutionPlan | null {
  switch (interval) {
    case "1m":
      return {
        path: "historical/minutes",
        aggregate: 1,
        intervalMs: 60_000
      };
    case "5m":
      return {
        path: "historical/minutes",
        aggregate: 5,
        intervalMs: 300_000
      };
    case "15m":
      return {
        path: "historical/minutes",
        aggregate: 15,
        intervalMs: 900_000
      };
    case "1h":
      return {
        path: "historical/hours",
        aggregate: 1,
        intervalMs: 3_600_000
      };
    case "4h":
      return {
        path: "historical/hours",
        aggregate: 4,
        intervalMs: 14_400_000
      };
    case "1d":
      return {
        path: "historical/days",
        aggregate: 1,
        intervalMs: 86_400_000
      };
    default:
      return null;
  }
}

function mapCandleRow(
  row: CoinDeskHistoricalRow,
  symbol: string,
  interval: CandleQuery["interval"],
  intervalMs: number
): MarketCandle | null {
  const timestamp = toFiniteNumber(row.TIMESTAMP);
  const open = toFiniteNumber(row.OPEN);
  const high = toFiniteNumber(row.HIGH);
  const low = toFiniteNumber(row.LOW);
  const close = toFiniteNumber(row.CLOSE);
  if (timestamp === null || open === null || high === null || low === null || close === null) {
    return null;
  }

  const openTimeMs = timestamp * 1000;
  const tradeCount = toFiniteNumber(row.TOTAL_INDEX_UPDATES);

  return {
    source: "coindesk",
    symbol,
    interval,
    openTime: new Date(openTimeMs).toISOString(),
    closeTime: new Date(openTimeMs + intervalMs).toISOString(),
    open,
    high,
    low,
    close,
    volume: toFiniteNumber(row.VOLUME),
    quoteVolume: toFiniteNumber(row.QUOTE_VOLUME),
    tradeCount: tradeCount === null ? null : Math.trunc(tradeCount),
    rawJson: JSON.stringify(row)
  };
}

function hasApiError(err: Record<string, unknown> | undefined): boolean {
  return !!err && Object.keys(err).length > 0;
}

function toCoinDeskInstrument(symbol: string): string {
  return `${symbol.toUpperCase()}-USD`;
}

function toFiniteNumber(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

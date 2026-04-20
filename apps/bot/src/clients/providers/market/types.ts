import type { CandleInterval, MarketCandle, MarketQuote } from "../../../domain/types.js";

export interface CandleQuery {
  symbol: string;
  interval: CandleInterval;
  startTime: string;
  endTime: string;
  limit?: number;
}

export interface MarketDataProvider {
  name: string;
  fetchQuotes(symbols: string[]): Promise<MarketQuote[]>;
  fetchCandles(query: CandleQuery): Promise<MarketCandle[]>;
}

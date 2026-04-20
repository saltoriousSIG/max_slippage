import type { MarketCandle, MarketQuote } from "../domain/types.js";
import type { CandleQuery, MarketDataProvider } from "./providers/market/types.js";

export interface MarketClient {
  fetchQuotes(symbols: string[]): Promise<MarketQuote[]>;
  fetchCandles(query: CandleQuery): Promise<MarketCandle[]>;
}

export class MultiProviderMarketClient implements MarketClient {
  constructor(private readonly providers: MarketDataProvider[]) {}

  async fetchQuotes(symbols: string[]): Promise<MarketQuote[]> {
    if (this.providers.length === 0) {
      return [];
    }

    const normalized = symbols.map((symbol) => symbol.toUpperCase());
    const collected = new Map<string, MarketQuote>();

    for (const provider of this.providers) {
      const missing = normalized.filter((symbol) => !collected.has(symbol));
      if (missing.length === 0) {
        break;
      }

      try {
        const quotes = await provider.fetchQuotes(missing);
        for (const quote of quotes) {
          const symbol = quote.symbol.toUpperCase();
          if (!collected.has(symbol)) {
            collected.set(symbol, {
              ...quote,
              symbol
            });
          }
        }
      } catch {
        continue;
      }
    }

    return normalized
      .map((symbol) => collected.get(symbol))
      .filter((quote): quote is MarketQuote => quote !== undefined);
  }

  async fetchCandles(query: CandleQuery): Promise<MarketCandle[]> {
    for (const provider of this.providers) {
      try {
        const candles = await provider.fetchCandles(query);
        if (candles.length > 0) {
          return candles;
        }
      } catch {
        continue;
      }
    }

    return [];
  }
}

export class StubMarketClient implements MarketClient {
  async fetchQuotes(_symbols: string[]): Promise<MarketQuote[]> {
    return [];
  }

  async fetchCandles(_query: CandleQuery): Promise<MarketCandle[]> {
    return [];
  }
}

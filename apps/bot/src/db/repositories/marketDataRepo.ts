import type Database from "better-sqlite3";
import type { CandleInterval, MarketCandle } from "../../domain/types.js";

interface OpenTimeRow {
  open_time: string;
}

interface CandleRow {
  source: string;
  symbol: string;
  interval: CandleInterval;
  open_time: string;
  close_time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number | null;
  quote_volume: number | null;
  trade_count: number | null;
  raw_json: string | null;
}

export class MarketDataRepository {
  private readonly upsertStmt;
  private readonly latestOpenTimeStmt;
  private readonly listRecentCandlesStmt;

  constructor(private readonly db: Database.Database) {
    this.upsertStmt = this.db.prepare(`
      INSERT INTO market_candles (
        source,
        symbol,
        interval,
        open_time,
        close_time,
        open,
        high,
        low,
        close,
        volume,
        quote_volume,
        trade_count,
        raw_json,
        ingested_at
      ) VALUES (
        @source,
        @symbol,
        @interval,
        @open_time,
        @close_time,
        @open,
        @high,
        @low,
        @close,
        @volume,
        @quote_volume,
        @trade_count,
        @raw_json,
        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      )
      ON CONFLICT(source, symbol, interval, open_time) DO UPDATE SET
        close_time = excluded.close_time,
        open = excluded.open,
        high = excluded.high,
        low = excluded.low,
        close = excluded.close,
        volume = excluded.volume,
        quote_volume = excluded.quote_volume,
        trade_count = excluded.trade_count,
        raw_json = excluded.raw_json,
        ingested_at = excluded.ingested_at
    `);

    this.latestOpenTimeStmt = this.db.prepare(`
      SELECT open_time
      FROM market_candles
      WHERE symbol = ?
        AND interval = ?
      ORDER BY open_time DESC
      LIMIT 1
    `);

    this.listRecentCandlesStmt = this.db.prepare(`
      SELECT
        source,
        symbol,
        interval,
        open_time,
        close_time,
        open,
        high,
        low,
        close,
        volume,
        quote_volume,
        trade_count,
        raw_json
      FROM market_candles
      WHERE symbol = ?
        AND interval = ?
      ORDER BY open_time DESC
      LIMIT ?
    `);
  }

  upsertCandles(candles: MarketCandle[]): number {
    const write = this.db.transaction((rows: MarketCandle[]) => {
      let changes = 0;
      for (const candle of rows) {
        const result = this.upsertStmt.run({
          source: candle.source,
          symbol: candle.symbol.toUpperCase(),
          interval: candle.interval,
          open_time: candle.openTime,
          close_time: candle.closeTime,
          open: candle.open,
          high: candle.high,
          low: candle.low,
          close: candle.close,
          volume: candle.volume,
          quote_volume: candle.quoteVolume,
          trade_count: candle.tradeCount,
          raw_json: candle.rawJson
        });
        changes += result.changes;
      }
      return changes;
    });

    return write(candles);
  }

  getLatestOpenTime(symbol: string, interval: CandleInterval): string | null {
    const row = this.latestOpenTimeStmt.get(symbol.toUpperCase(), interval) as OpenTimeRow | undefined;
    return row?.open_time ?? null;
  }

  listRecentCandles(symbol: string, interval: CandleInterval, limit = 200): MarketCandle[] {
    const rows = this.listRecentCandlesStmt.all(symbol.toUpperCase(), interval, limit) as CandleRow[];
    return rows.map((row) => ({
      source: row.source,
      symbol: row.symbol,
      interval: row.interval,
      openTime: row.open_time,
      closeTime: row.close_time,
      open: row.open,
      high: row.high,
      low: row.low,
      close: row.close,
      volume: row.volume,
      quoteVolume: row.quote_volume,
      tradeCount: row.trade_count,
      rawJson: row.raw_json
    }));
  }
}

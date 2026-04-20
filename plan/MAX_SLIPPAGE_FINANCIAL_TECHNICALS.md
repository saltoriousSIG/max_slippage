# Maximillion Slippage — Economics & Math

## Phase 2: Synthetic Trades on Majors

### The Vig

The house edge is an odds skew on every trade. User risks $100 to win $95. The payout multiple (m) is 0.95.

At a perfect 50/50 win rate over 100 trades:
- House collects from 50 losers: 50 × $100 = $5,000
- House pays 50 winners: 50 × $95 = $4,750
- Net: +$250

The house is profitable at any user win rate below 51.3%. Break-even win rate = 100 / (100 + 95) = 51.28%.

At 45% user win rate (historically typical for retail):
- 100 trades: 55 losses × $100 = $5,500 collected. 45 wins × $95 = $4,275 paid.
- Net: +$1,225 per 100 trades.

At 48% user win rate (crypto-native Farcaster users, better than average):
- 100 trades: 52 losses × $100 = $5,200. 48 wins × $95 = $4,560.
- Net: +$640 per 100 trades.

The edge is structural regardless of trader skill. The vig absorbs skill up to 51.28%.

### Internal Netting

When two users take opposite sides (one long, one short) on the same asset, they're matched against each other. The treasury backs only the directional imbalance.

With 60% netting (conservative — single asset BTC will often see 50/50 directional split in normal conditions):
- Effective liability per $1 of user stake: 0.95 × 0.40 = $0.38
- Capacity multiplier: 1 / 0.40 = 2.5x

A $2,000 treasury with no netting supports ~$21 max positions (at 1% risk per trade).
A $2,000 treasury with 60% netting supports ~$50 max positions.

Netting revenue: on netted trades the treasury has zero exposure but still collects the vig from both sides. Per netted pair on $100 stakes: $5 pure profit, zero risk.

### Bankroll Buckets

Treasury (T) is split:
- 70% settlement reserve: $1,400 on $2K treasury. Never touched for new trades. Covers outstanding liabilities on open positions.
- 25% active risk: $500 on $2K treasury. This is what you size positions against. All caps reference this number.
- 5% ops/gas: $100 on $2K treasury.

### Position Sizing Caps

Let S = user stake, m = 0.95 (payout multiple), L = house max liability per trade = m × S.

Hard caps (all reference total treasury T, not active risk):
- L ≤ 1.0% of T per trade
- sum(all open L) ≤ 12% of T
- sum(open L, same direction) ≤ 6% of T

### Config Table (with 60% netting)

Treasury $2,000:
- Max stake per trade: $50
- Max open stakes (all): $631
- Max open stakes (one side): $315
- Max concurrent at max size: 12
- Daily stop loss: $60 (3% of T)

Treasury $5,000:
- Max stake per trade: $130
- Max open stakes (all): $1,578
- Max open stakes (one side): $789
- Max concurrent at max size: 12
- Daily stop loss: $150

Treasury $15,000:
- Max stake per trade: $390
- Max open stakes (all): $4,736
- Max open stakes (one side): $2,368
- Max concurrent at max size: 12
- Daily stop loss: $450

### Drawdown Ladder

Drawdown measured as % decline from treasury high-water mark:
- <5%: all caps at 100%
- 5-10%: all caps reduced to 75%
- 10-15%: all caps reduced to 50%
- >15%: new trades paused, only settlements and closes
- Daily realized loss hits 3% of T: stop new risk until next UTC day

Example on $2K treasury: treasury drops to $1,700 (15% drawdown). All new trades paused. Bot casts something about taking a break. Treasury recovers through settling existing winning positions or next day's activity. Once back above $1,700 threshold, caps resume at 50%. Above $1,800, caps at 75%. Above $1,900, full caps.

### Daily Revenue Model

Assumptions: $10K treasury, $100 positions, 50 trades/day, 48% user win rate, 60% netting.

Netted trades: 30 (60% of 50). Revenue = 30 × ($100 × 0.05 vig from combined sides) = $75. Risk: zero.

Unmatched trades: 20.
- User wins: 20 × 0.48 = 9.6 → ~10 wins. House pays 10 × $95 = $950.
- User loses: 20 × 0.52 = 10.4 → ~10 losses. House collects 10 × $100 = $1,000.
- Net from unmatched: +$50.

Total daily revenue: $75 (netting) + $50 (unmatched edge) = $125/day.

Revenue split: 70% to treasury ($87.50), 30% to operator ($37.50).

Monthly: ~$3,750 total. ~$1,125 to operator. ~$2,625 treasury growth.

At 200 trades/day same assumptions: ~$500/day total. ~$150/day to operator. ~$4,500/month operator.

### Timeout Settlement

If neither TP (+5%) nor SL (-5%) is hit within 4 hours, position closes at current market price. Payout is proportional:

If BTC moved +1.5% in user's favor: user wins 1.5/5 × $95 = $28.50.
If BTC moved -2% against user: user loses 2/5 × $100 = $40.

The proportional settlement preserves the vig ratio at any exit point.

---

## Phase 2 Extension: Exotic Bet Pricing Engine

### Core Principle

Every exotic bet is a probability estimate converted to a payout, skewed by the house vig.

fair_payout = 1 / probability
offered_payout = fair_payout × (1 - vig)

Example: bot estimates 35% probability. Fair payout = 1/0.35 = 2.857x. At 5% vig: offered payout = 2.857 × 0.95 = 2.714x. User stakes $50, wins $135.71 if correct.

### Volatility as the Universal Input

Realized volatility is calculated from historical price data:
1. Pull last N hours of candle data (close prices)
2. Calculate log returns: r_i = ln(price_i / price_{i-1})
3. Standard deviation of returns = σ (per candle period)
4. Annualize or scale to target window: σ_window = σ_candle × sqrt(candles_in_window)

Use empirical distribution (actual historical returns) rather than gaussian for fat-tail accuracy. For any probability calculation, count how many times the event occurred in historical data over the same window size.

### Pricing by Bet Type

**Touch bet: "BTC hits $X within T minutes"**

First-passage probability. Inputs: current price (S), target (X), time window (T), volatility (σ).

distance = |ln(X/S)| / (σ × sqrt(T))

For a simple approximation: probability ≈ 2 × (1 - Φ(distance))
where Φ is the standard normal CDF.

For better accuracy use empirical data: count historical windows of length T where price touched or exceeded the target distance.

Example: BTC at $60,000, target $62,000, 1 hour window.
- Distance: ln(62000/60000) = 0.0328 (3.28%)
- Hourly vol: say 0.8%
- distance in vol units: 0.0328 / 0.008 = 4.1 standard deviations
- Probability from normal: very low (~0.002%)
- Probability from empirical fat-tail data: maybe 3-5% (crypto has fat tails)
- This is why empirical > gaussian. The normal distribution massively underprices tail events in crypto.

**Range bet: "BTC stays between $X and $Y for T minutes"**

Probability that price stays within bounds for the full duration. Double-barrier problem.

Empirical approach: look at last 1000 windows of length T. Count how many times max drawdown stayed within the lower bound AND max drawup stayed within the upper bound. That ratio is your probability.

Tighter range = lower probability = higher payout.
Longer duration = lower probability = higher payout.

Example: BTC at $60,000, range $59,700-$60,300 (±0.5%), 1 hour.
- Historical data shows BTC stays within ±0.5% for a full hour maybe 40% of the time.
- Fair payout: 1/0.40 = 2.5x. With vig: 2.375x.
- $50 stake wins $118.75.

**Volatility bet: "BTC moves more than X% in either direction within T minutes"**

Probability of exceeding threshold in either tail.

P(|move| > X%) = count of historical windows where absolute return exceeded X% / total windows.

Example: "BTC moves more than 3% in 4 hours."
- Check last 1000 four-hour windows.
- Say 8% of them had a >3% move.
- Fair payout: 12.5x. With vig: 11.875x.
- $50 stake wins $593.75. High payout, low probability. Fun bet.

**Candle bet: "Next 1hr BTC candle is green"**

Pure empirical. Count green vs red candles in last N periods.

If historical data shows 52% green candles: fair payout = 1/0.52 = 1.923x. With vig: 1.827x.
$50 stake wins $91.35. Basically a coin flip with a small skew.

Can adjust by conditioning on context: "green candle AFTER a red candle" might have different historical probability than unconditional. The pricing engine can incorporate recent candle context.

**Speed bet: "BTC moves 2% within over/under 45 minutes"**

Inverse first-passage. How long until a move of size X occurs?

Build empirical distribution of "time to X% move" from historical data. Find the median and percentiles. User picks over/under on a time estimate. Price based on where their estimate falls in the distribution.

Example: historical median time for BTC to move 2% is 6 hours. User bets under 2 hours.
- Empirical probability of 2% move within 2 hours: maybe 15%.
- Fair payout: 6.67x. With vig: 6.33x.

**First-to-move: "BTC hits $62K before it hits $58K"**

Two barriers, which gets touched first. Probability depends on distance to each barrier and drift.

Simple approximation: P(upper first) = (S - lower) / (upper - lower)
At S=$60K, upper=$62K, lower=$58K: P = (60-58)/(62-58) = 50%. Fair coin flip if equidistant.

If asymmetric — S=$60K, upper=$61K, lower=$58K: P(upper) = (60-58)/(61-58) = 66.7%.
Fair payout on upper: 1.5x. With vig: 1.425x.

Better to use empirical data with drift consideration — in a trending market the probabilities skew.

**Relative bet: "ETH outperforms BTC over 4 hours"**

Calculate the ratio ETH/BTC. Track it over T window. If ratio increases, ETH outperformed.

Empirical: check last 1000 four-hour windows. Count how many times ETH/BTC ratio increased. That's your probability.

If historically 47%: fair payout = 2.128x. With vig: 2.021x.

**Parlay: "BTC green candle AND ETH up 2% in next hour"**

Price each leg independently. Multiply probabilities (assuming independence — reasonable for different bet types, less so for correlated assets).

Leg 1: BTC green candle, P = 52%.
Leg 2: ETH up 2% in 1 hour, P = 12%.

Combined P = 0.52 × 0.12 = 6.24%.
Fair payout: 16.03x. With vig: 15.2x.
$50 wins $760. Degen energy.

For correlated assets (BTC + ETH tend to move together), apply a correlation adjustment. If correlation is 0.7, the joint probability of both going up is higher than the product of independent probabilities. The pricing engine needs a correlation matrix for asset pairs. Mispricing parlays on correlated assets is the biggest risk — users who understand correlation will exploit it.

### Pricing Engine Error Handling

The bot should refuse to price bets it can't estimate with reasonable confidence:
- Insufficient historical data for the window size
- Asset too new (less than 7 days of price data)
- Window too long (>24 hours — too many confounding factors)
- Bet structure too complex to decompose into known probability types

Response: "I can't price that with confidence. Try a simpler bet or a shorter window."

### Vig Scaling by Bet Complexity

Simple bets (directional, candle): 5% vig. Users have decent intuition, tight vig needed to feel fair.

Medium complexity (touch, range, first-to): 7-8% vig. Users have worse intuition, more room to skew.

Complex (speed, volatility, parlay): 10% vig. Users have almost no intuition about these probabilities. Wider vig is invisible.

---

## Phase 3: Leveraged Small Cap Economics

### Position Mechanics

User stake: $50 (collateral / first-loss buffer)
Leverage: 3x
Treasury contribution: $100
Total position: $150 (real AMM buy)

Spread: 0.5% on entry ($0.75) + 0.5% on exit. Collected regardless of outcome.
Funding fee: 0.01% per hour on the total position ($0.015/hr on $150).

**User wins — token up 10%:**
- Position value: $165
- Profit: $15
- Treasury takes $100 back (whole)
- Exit spread: $0.83
- User receives: $50 + $15 - $0.75 entry spread - $0.83 exit spread - funding fees = ~$63
- Treasury P&L: +$1.58 (spreads) + funding fees
- User return: +26% on $50 collateral from a 10% token move

**User loses — token down 10%:**
- Position value: $135
- Loss: $15 from user collateral
- Treasury takes $100 back (whole)
- User receives: $50 - $15 - $0.75 entry - $0.68 exit - funding = ~$33
- Treasury P&L: +$1.43 (spreads) + funding

**Liquidation — token down 28% (conservative trigger for 3x):**
- Position value: $108
- Treasury takes $100 back
- Remaining $8 covers exit spread and slippage
- User receives: $0
- Treasury P&L: whole, plus accumulated spreads and funding
- Buffer: theoretical liquidation at 33%, triggered at 28% = 5% buffer for slippage on the AMM sell

**At 5x leverage (pools >$100K liquidity):**
- User stake: $50, treasury contribution: $200, total position: $250
- Liquidation trigger at ~17% (theoretical at 20%, 3% buffer)
- User return on 10% move: +50% on collateral
- Higher risk, faster liquidation, more exciting

### Why Treasury is Protected

The user's collateral is always the first-loss buffer. On a 3x position:
- Token must drop >33% before treasury takes any loss
- Liquidation triggers at 28%, giving 5% buffer for execution
- Treasury only loses money if the token gaps down past 33% faster than the liquidation can execute

On a well-monitored system with Chainlink Automation checking every block (2 seconds on Base), a gap through the buffer requires a >5% instant move in a single block. On a $200K liquidity pool this would require someone dumping ~$10K of tokens in one transaction. Possible but unlikely on vetted projects.

### Revenue Per Listed Token

Per trade: 0.5% spread × 2 (entry + exit) = 1% of position size.
On a $150 position: $1.50 per round trip.
Funding: $0.015/hr on $150. Average position open 4 hours: $0.06.
Total per trade: ~$1.56.

At 30 trades/day on a listed token: $46.80/day.
Split 70/30 treasury/operator: $32.76 treasury, $14.04 operator.

Plus: token inventory appreciation if the project succeeds. 130K DONUT at current prices = ~$1,500. If DONUT 2x from bot-driven volume: $1,500 unrealized gain on inventory.

### Listing Economics

Project provides 5-10% of supply. Example: 5% of a 1B supply token = 50M tokens.

Split:
- 60% to bot inventory for trading operations (30M tokens)
- 40% to operator as listing fee (20M tokens)

On a $200K market cap token, 5% of supply = $10K in tokens.
- $6K in bot inventory
- $4K to operator

The operator's 40% is their fee. They can hold for appreciation or sell on their own terms.

### AMM Impact Constraints

Max position size is limited by pool impact. Rule: bot's trade cannot move the pool more than 1%.

On a $200K liquidity pool (roughly $100K on each side of the pair):
- 1% impact ≈ $1,000 trade size
- At 3x leverage with $50 user stake: $150 position. Impact: ~0.15%. Well within limit.
- At 3x leverage with $300 user stake: $900 position. Impact: ~0.9%. Near limit.
- At 5x leverage with $200 user stake: $1,000 position. At limit.

This naturally caps position sizes on thinner pools without manual configuration.

### Liquidation Cascade Risk

Worst case: 5 users all 3x long on the same token, token drops 28%, all liquidate simultaneously.

5 × $150 positions = $750 in sell pressure hitting a $200K pool.
Impact: ~0.75%. Manageable. Price drops an additional 0.75% from the liquidation sells themselves.

10 simultaneous liquidations on a $50K pool would be more dangerous:
10 × $150 = $1,500 sell on a $50K pool = 3% impact on top of the 28% drop.
Treasury buffer of 5% absorbs this, but barely.

This is why the pool depth checker matters. Thinner pools get lower max concurrent positions, not just lower max individual position sizes.

### Oracle Defense Cost Analysis

**Commit-reveal + next-block pricing:**

Cost to manipulate on a $200K pool:
1. Pump price 5%: requires ~$10K buy. Capital at risk to arbitrage.
2. Sustain across block boundary (2 seconds): arb bots can act, additional capital needed.
3. Maximum extractable value from one $150 position: $150 × 5% = $7.50 profit if manipulation works perfectly.

Cost of attack (~$10K at risk) vs reward ($7.50): ratio of 1333:1 against the attacker.

Even on a $50K pool where pumping 5% costs ~$2.5K, the ratio is 333:1 against. Not worth it.

The defense breaks down only if position sizes are very large relative to pool depth, which the pool impact cap prevents.

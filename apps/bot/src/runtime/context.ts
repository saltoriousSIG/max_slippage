import type Database from "better-sqlite3";
import { DecisionEngine } from "../brain/decisionEngine.js";
import type { AppConfig } from "../config.js";
import { NeynarFarcasterClient, type FarcasterClient } from "../clients/farcasterClient.js";
import { createEmbeddingClientFromEnv } from "../clients/embeddingClient.js";
import { VercelAiLlmClient, type LlmClient } from "../clients/llmClient.js";
import { MultiProviderMarketClient, type MarketClient } from "../clients/marketClient.js";
import { CoinDeskMarketDataProvider } from "../clients/providers/market/coindeskProvider.js";
import { AggregatedNewsClient, type NewsClient } from "../clients/newsClient.js";
import { CoinDeskNewsProvider } from "../clients/providers/news/coindeskProvider.js";
import { createLlmModelFromEnv } from "../clients/modelFactory.js";
import { ApiCacheRepository } from "../db/repositories/cacheRepo.js";
import { InteractionsRepository } from "../db/repositories/interactionsRepo.js";
import { JobsRepository } from "../db/repositories/jobsRepo.js";
import { LongTermMemoryRepository } from "../db/repositories/longTermMemoryRepo.js";
import { MarketDataRepository } from "../db/repositories/marketDataRepo.js";
import { NewsRepository } from "../db/repositories/newsRepo.js";
import { OutboxActionsRepository } from "../db/repositories/outboxActionsRepo.js";
import { BotStateRepository } from "../db/repositories/stateRepo.js";
import { UsersRepository } from "../db/repositories/usersRepo.js";
import { SystemPromptStore } from "../brain/systemPromptStore.js";
import { FarcasterPlatformAdapter } from "../platform/adapters/farcasterAdapter.js";
import { TwitchPlatformAdapter } from "../platform/adapters/twitchAdapter.js";
import { TwitterPlatformAdapter } from "../platform/adapters/twitterAdapter.js";
import { ContextCacheService } from "../services/contextCacheService.js";
import { ActionDispatcher } from "../platform/dispatcher.js";
import { IdentityService } from "../services/identityService.js";
import { LlmToolingService } from "../services/llmToolingService.js";
import { LongTermMemoryService } from "../services/longTermMemoryService.js";
import { MessagingService } from "../services/messagingService.js";
import { PersonaEvolutionService } from "../services/personaEvolutionService.js";

export interface AppContext {
  config: AppConfig;
  db: Database.Database;
  usersRepo: UsersRepository;
  interactionsRepo: InteractionsRepository;
  longTermMemoryRepo: LongTermMemoryRepository;
  marketDataRepo: MarketDataRepository;
  newsRepo: NewsRepository;
  cacheRepo: ApiCacheRepository;
  contextCacheService: ContextCacheService;
  jobsRepo: JobsRepository;
  stateRepo: BotStateRepository;
  outboxActionsRepo: OutboxActionsRepository;
  farcasterClient: FarcasterClient;
  market: MarketClient;
  news: NewsClient;
  llm: LlmClient;
  actionDispatcher: ActionDispatcher;
  messagingService: MessagingService;
  identityService: IdentityService;
  longTermMemoryService: LongTermMemoryService;
  llmToolingService: LlmToolingService;
  personaEvolutionService: PersonaEvolutionService;
  decisionEngine: DecisionEngine;
}

export function createAppContext(config: AppConfig, db: Database.Database): AppContext {
  const farcasterClient = new NeynarFarcasterClient({
    apiKey: config.neynarApiKey,
    signerUuid: config.signerUuid,
    botFid: config.farcasterFid,
    baseUrl: config.neynarBaseUrl
  });
  const marketClient = new MultiProviderMarketClient([new CoinDeskMarketDataProvider()]);
  const newsClient = new AggregatedNewsClient([new CoinDeskNewsProvider()]);

  const usersRepo = new UsersRepository(db);
  const longTermMemoryRepo = new LongTermMemoryRepository(db);
  const marketDataRepo = new MarketDataRepository(db);
  const newsRepo = new NewsRepository(db);
  const outboxActionsRepo = new OutboxActionsRepository(db);
  const cacheRepo = new ApiCacheRepository(db);
  const contextCacheService = new ContextCacheService(cacheRepo);
  const interactionsRepo = new InteractionsRepository(db);

  const actionDispatcher = new ActionDispatcher([
    new FarcasterPlatformAdapter(farcasterClient),
    new TwitterPlatformAdapter(),
    new TwitchPlatformAdapter()
  ]);

  const messagingService = new MessagingService(actionDispatcher, outboxActionsRepo);
  const identityService = new IdentityService(usersRepo);
  const embeddingClient = createEmbeddingClientFromEnv();
  const longTermMemoryService = new LongTermMemoryService(longTermMemoryRepo, embeddingClient);
  const llmToolingService = new LlmToolingService(
    contextCacheService,
    identityService,
    interactionsRepo,
    marketDataRepo,
    longTermMemoryService
  );
  const llm = new VercelAiLlmClient({ modelFactory: createLlmModelFromEnv });
  const personaEvolutionService = new PersonaEvolutionService(
    llm,
    longTermMemoryService,
    new SystemPromptStore()
  );

  return {
    config,
    db,
    usersRepo,
    interactionsRepo,
    longTermMemoryRepo,
    marketDataRepo,
    newsRepo,
    cacheRepo,
    contextCacheService,
    jobsRepo: new JobsRepository(db),
    stateRepo: new BotStateRepository(db),
    outboxActionsRepo,
    farcasterClient,
    market: marketClient,
    news: newsClient,
    llm,
    actionDispatcher,
    messagingService,
    identityService,
    longTermMemoryService,
    llmToolingService,
    personaEvolutionService,
    decisionEngine: new DecisionEngine({ replyProbability: config.replyProbability })
  };
}

export interface ProviderApiConfig {
  baseURL: string;
  headers: Record<string, string>;
}

export interface ProviderModule {
  name: string;
  supportsToolCalling: boolean;
  resolve(modelId: string): unknown;
  getApiConfig(): ProviderApiConfig;
}

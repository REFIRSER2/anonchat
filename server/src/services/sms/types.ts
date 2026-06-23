export interface SendSmsParams {
  to: string;
  message: string;
}

export interface SendSmsResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface SmsProvider {
  readonly name: string;
  send(params: SendSmsParams): Promise<SendSmsResult>;
}

export interface SmsRegionConfig {
  /** Two-letter country code (e.g., 'KR', 'US', 'JP') */
  region: string;
  /** Provider name to use for this region */
  provider: string;
}

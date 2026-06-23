import { SmsProvider, SendSmsParams, SendSmsResult } from '../types';

export class SolapiProvider implements SmsProvider {
  readonly name = 'solapi';
  private messageService: any;
  private senderNumber: string;

  constructor() {
    const apiKey = process.env.SMS_SOLAPI_API_KEY;
    const apiSecret = process.env.SMS_SOLAPI_API_SECRET;
    this.senderNumber = process.env.SMS_SOLAPI_SENDER || '';

    if (!apiKey || !apiSecret) {
      throw new Error('SOLAPI credentials not configured: SMS_SOLAPI_API_KEY and SMS_SOLAPI_API_SECRET required');
    }
    if (!this.senderNumber) {
      throw new Error('SOLAPI sender number not configured: SMS_SOLAPI_SENDER required');
    }

    const { SolapiMessageService } = require('solapi');
    this.messageService = new SolapiMessageService(apiKey, apiSecret);
  }

  async send(params: SendSmsParams): Promise<SendSmsResult> {
    try {
      // SOLAPI requires phone numbers without special characters (e.g., 01012345678)
      const to = params.to.replace(/[^0-9]/g, '');
      const from = this.senderNumber.replace(/[^0-9]/g, '');

      const result = await this.messageService.send({
        to,
        from,
        text: params.message,
      });

      console.log(`[SMS:solapi] Sent to ${to}, result:`, JSON.stringify(result));
      return { success: true, messageId: result?.groupId || result?.messageId };
    } catch (error: any) {
      console.error(`[SMS:solapi] Failed to send to ${params.to}:`, error?.message || error);
      return { success: false, error: error?.message || 'SOLAPI send failed' };
    }
  }
}

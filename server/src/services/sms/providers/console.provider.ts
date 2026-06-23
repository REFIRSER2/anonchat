import { SmsProvider, SendSmsParams, SendSmsResult } from '../types';

export class ConsoleProvider implements SmsProvider {
  readonly name = 'console';

  async send(params: SendSmsParams): Promise<SendSmsResult> {
    console.log(`\n========================================`);
    console.log(`  SMS Verification Code`);
    console.log(`  To: ${params.to}`);
    console.log(`  Message: ${params.message}`);
    console.log(`========================================\n`);

    return { success: true, messageId: `console-${Date.now()}` };
  }
}

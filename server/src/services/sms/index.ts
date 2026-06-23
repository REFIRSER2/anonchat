import { getProvider, getServerRegion } from './provider-factory';

export { registerProvider, listProviders, getServerRegion } from './provider-factory';
export type { SmsProvider, SendSmsParams, SendSmsResult, SmsRegionConfig } from './types';

/**
 * Send an SMS verification code.
 *
 * Uses the server's configured region (SERVER_REGION env var) to select
 * the appropriate SMS provider. No client-side countryCode needed.
 *
 * @param phone - Recipient phone number
 * @param code  - Verification code to send
 */
export async function sendSms(phone: string, code: string): Promise<void> {
  const provider = getProvider();
  const serverRegion = getServerRegion();
  const message = `[AnonChat] 인증번호: ${code}\nVerification code: ${code}`;

  console.log(`[SMS] Sending via "${provider.name}" to ${phone}${serverRegion ? ` (server region: ${serverRegion})` : ''}`);

  const result = await provider.send({ to: phone, message });

  if (!result.success) {
    console.error(`[SMS] Send failed via "${provider.name}":`, result.error);
    throw new Error(`SMS send failed: ${result.error}`);
  }
}

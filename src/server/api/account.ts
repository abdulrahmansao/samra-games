import { authenticatePhone, accountFailure, getAccountDetails, getPrincipal, updateAccount, jsonResponse, logoutPhone, readSmallJson, requireSameSite } from '@/lib/accounts';
import { authenticateEmail, linkEmailWithPassword } from '@/lib/email-auth';
import { emailVerificationStatus, otpPresentation, requestEmailOtp, verifyEmailOtp } from '@/server/email-otp';
import { getPlayerStats } from '@/server/player-stats';
import { attachMarketingAttribution } from '@/server/marketing-auth';

export async function GET(request: Request) {
  try {
    if(new URL(request.url).searchParams.get('view')==='stats')return jsonResponse(await getPlayerStats(await getPrincipal(request)));
    const [details, content] = await Promise.all([getAccountDetails(request), otpPresentation()]);
    return jsonResponse({ ...details, verification: emailVerificationStatus(), otpContent: content });
  } catch (error) { return accountFailure(error); }
}

export async function POST(request: Request) {
  try {
    requireSameSite(request);
    const body = await readSmallJson(request, 4096);
    if (body.action === 'logout') return await logoutPhone(request);
    if (body.action === 'register') return emailVerificationStatus().enabled
      ? await requestEmailOtp(request, { ...body, purpose: 'signup' })
      : await attachMarketingAttribution(request, await authenticateEmail(request, body));
    if (body.action === 'requestOtp') return await requestEmailOtp(request, body);
    if (body.action === 'verifyOtp') return await attachMarketingAttribution(request, await verifyEmailOtp(request, body));
    if (body.action === 'linkEmail') return await linkEmailWithPassword(request, body);
    if (body.action === 'legacyLogin') return await attachMarketingAttribution(request, await authenticatePhone(request, { ...body, action: 'login' }));
    if (['profile', 'password', 'logoutOthers'].includes(String(body.action))) return await updateAccount(request, body);
    return await attachMarketingAttribution(request, await authenticateEmail(request, body));
  } catch (error) { return accountFailure(error); }
}

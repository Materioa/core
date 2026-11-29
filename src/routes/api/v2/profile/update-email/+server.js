import { json } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { verifyToken, supabaseAdmin } from '$lib/server/supabase.js';
import { getMongoDb, withMongoTimeout } from '$lib/server/mongodb.js';
import nodemailer from 'nodemailer';

const AUTH_URL =
	(typeof process !== 'undefined' && process.env
		? process.env.PUBLIC_MATERIO_AUTH_URL || process.env.VITE_MATERIO_AUTH_URL
		: null) || 'https://auth.getmaterio.app';

function getToken(request) {
	const auth = request.headers.get('authorization') || request.headers.get('Authorization') || '';
	if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
	try {
		const cookie = request.headers.get('cookie') || '';
		const parts = Object.fromEntries(
			cookie.split(';').map((c) => {
				const idx = c.indexOf('=');
				if (idx < 0) return [c.trim(), ''];
				return [c.slice(0, idx).trim(), decodeURIComponent(c.slice(idx + 1))];
			})
		);
		return parts.token || parts.materio_auth_token || parts.materio_token || null;
	} catch {
		return null;
	}
}

async function resolveUserId(token) {
	const decoded = verifyToken(token);
	if (decoded?.id || decoded?.sub) return decoded.id || decoded.sub;

	// Fallback: verify token via auth service if JWT_SECRET differs locally
	try {
		const res = await fetch(`${AUTH_URL}/api/v2/profile`, {
			headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
		});
		if (!res.ok) return null;
		const data = await res.json();
		return data?.user?.id || null;
	} catch {
		return null;
	}
}

export async function GET({ request }) {
	try {
		const token = getToken(request);
		if (!token) return json({ error: 'Authentication token required' }, { status: 401 });

		const userId = await resolveUserId(token);
		if (!userId) return json({ error: 'Invalid or expired token' }, { status: 401 });

		const [{ data: user, error: userErr }, lock] = await Promise.all([
			supabaseAdmin.from('users').select('id, email').eq('id', userId).single(),
			(async () => {
				try {
					const db = await getMongoDb();
					return await withMongoTimeout(
						db.collection('email_locks').findOne({ userId, locked: true }),
						5000,
						'email_locks find'
					);
				} catch {
					return null;
				}
			})()
		]);

		if (userErr || !user) return json({ error: 'User not found' }, { status: 404 });

		const email = String(user.email || '').toLowerCase();
		const emailLocked = Boolean(lock);
		const needsPersonalEmail = !emailLocked && email.endsWith('@paruluniversity.ac.in');

		return json({ email, emailLocked, needsPersonalEmail }, { status: 200 });
	} catch (err) {
		return json({ error: err?.message || 'Failed to check email status' }, { status: 500 });
	}
}

export async function POST({ request }) {
	try {
		const token = getToken(request);
		if (!token) return json({ error: 'Authentication token required' }, { status: 401 });

		const userId = await resolveUserId(token);
		if (!userId) return json({ error: 'Invalid or expired token' }, { status: 401 });

		const body = await request.json().catch(() => ({}));
		const action = String(body?.action || 'confirm');
		const newEmail = String(body?.email || '').trim().toLowerCase();

		if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
			return json({ error: 'Please enter a valid personal email address.' }, { status: 400 });
		}

		const db = await getMongoDb();
		const existingLock = await withMongoTimeout(
			db.collection('email_locks').findOne({ userId, locked: true }),
			5000,
			'email_locks check'
		);
		if (existingLock) {
			return json(
				{ error: 'Your email address has already been updated and is now locked.', emailLocked: true },
				{ status: 403 }
			);
		}

		const { data: user, error: userErr } = await supabaseAdmin
			.from('users')
			.select('id, username, display_name, email, profile_picture')
			.eq('id', userId)
			.single();

		if (userErr || !user) return json({ error: 'User not found' }, { status: 404 });

		const { data: duplicateUser } = await supabaseAdmin
			.from('users')
			.select('id')
			.ilike('email', newEmail)
			.neq('id', userId)
			.maybeSingle();

		if (duplicateUser) {
			return json({ error: 'This email address is already in use by another Materio ID.' }, { status: 409 });
		}

		if (action === 'send-otp') {
			const otp = Math.floor(100000 + Math.random() * 900000).toString();
			const expiresAt = Date.now() + 10 * 60 * 1000;

			await withMongoTimeout(
				db.collection('email_update_otps').updateOne(
					{ userId, email: newEmail },
					{ $set: { userId, email: newEmail, otp, expiresAt, createdAt: Date.now() } },
					{ upsert: true }
				),
				5000,
				'email_update_otps upsert'
			);

			const resendKey = env.RESEND_API_KEY || process.env.RESEND_API_KEY;
			const fromEmail = env.SMTP_FROM || process.env.SMTP_FROM || 'support@getmaterio.app';
			const fromName = env.SMTP_FROM_NAME || process.env.SMTP_FROM_NAME || 'Materio';
			const smtpEmail = env.SMTP_EMAIL || process.env.SMTP_EMAIL || env.SMTP_USER || process.env.SMTP_USER;
			const smtpPass = env.SMTP_PASSWORD || process.env.SMTP_PASSWORD || env.SMTP_PASS || process.env.SMTP_PASS;
			const smtpHost = env.SMTP_HOST || process.env.SMTP_HOST || 'smtp.gmail.com';
			const smtpPort = Number(env.SMTP_PORT || process.env.SMTP_PORT || 587);

			const subject = `${otp} is your One time code or OTP for Materio`;
			const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${otp} is your One time code or OTP for Materio</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f7f7f2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased;">
  <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #f7f7f2; width: 100%; margin: 0; padding: 0;">
    <tr>
      <td align="center" style="padding: 40px 16px;">
        <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 440px; background-color: #ece9e2; border-radius: 28px; padding: 8px; border: 1px solid rgba(0, 0, 0, 0.08); box-shadow: 0 16px 36px -8px rgba(0, 0, 0, 0.12);">
          <tr>
            <td>
              <table role="presentation" border="0" cellpadding="0" cellspacing="0" width="100%" style="background-color: #ffffff; border-radius: 22px; border: 1px solid rgba(0, 0, 0, 0.06); text-align: left;">
                <tr>
                  <td style="padding: 36px 30px;">
                    <h1 style="margin: 0 0 8px; font-family: Garamond, 'EB Garamond', Baskerville, Georgia, serif; font-size: 28px; font-weight: normal; color: #0e0f0c; letter-spacing: -0.02em; line-height: 1.25; text-align: left;">
                      Verify your personal email
                    </h1>
                    <p style="margin: 0 0 24px; font-size: 14px; color: #78716c; line-height: 1.5; text-align: left;">
                      Use this code to confirm and lock your new Materio ID email (${newEmail}).
                    </p>
                    <div style="background-color: #f7f7f2; border: 1px solid rgba(0, 0, 0, 0.08); border-radius: 14px; padding: 18px 20px; margin: 0 0 24px 0; max-width: 280px; text-align: center;">
                      <span style="font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, Courier, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #0e0f0c; display: inline-block;">
                        ${otp}
                      </span>
                    </div>
                    <p style="margin: 0; font-size: 11px; color: #a8a29e; line-height: 1.6; text-align: left;">
                      This code expires in 10 minutes.<br />
                      If you did not make this request, you can safely disregard this email.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

			let sent = false;
			if (resendKey) {
				try {
					const resendRes = await fetch('https://api.resend.com/emails', {
						method: 'POST',
						headers: {
							Authorization: `Bearer ${resendKey}`,
							'Content-Type': 'application/json'
						},
						body: JSON.stringify({
							from: `"${fromName}" <${fromEmail}>`,
							to: [newEmail],
							subject,
							html
						})
					});
					if (resendRes.ok) sent = true;
				} catch (e) {
					console.warn('[update-email] Resend send error:', e?.message || e);
				}
			}

			if (!sent) {
				// On Cloudflare Workers, raw SMTP TCP connections close unexpectedly.
				// Delegate OTP email delivery to materio-auth (which uses Resend HTTP API).
				try {
					const authHeader = request.headers.get('authorization') || request.headers.get('Authorization') || `Bearer ${token}`;
					const authRes = await fetch(`${AUTH_URL}/api/v2/profile/update-email`, {
						method: 'POST',
						headers: {
							'Content-Type': 'application/json',
							Authorization: authHeader
						},
						body: JSON.stringify({ action: 'send-otp', email: newEmail })
					});
					const authData = await authRes.json().catch(() => ({}));
					if (authRes.ok && authData?.success) {
						return json(authData, { status: 200 });
					}
					return json({ error: authData?.error || 'Failed to send verification email.' }, { status: authRes.status || 500 });
				} catch (proxyErr) {
					return json({ error: proxyErr?.message || 'Failed to send verification email.' }, { status: 500 });
				}
			}

			return json({ success: true, otpSent: true, message: `Verification code sent to ${newEmail}` }, { status: 200 });
		}

		const otpCode = String(body?.otp || '').trim();
		if (!otpCode) {
			return json({ error: 'Verification code is required.' }, { status: 400 });
		}

		const otpRecord = await withMongoTimeout(
			db.collection('email_update_otps').findOne({
				userId,
				email: newEmail,
				otp: otpCode,
				expiresAt: { $gt: Date.now() }
			}),
			5000,
			'email_update_otps find'
		);

		if (!otpRecord) {
			return json({ error: 'Invalid or expired verification code.' }, { status: 400 });
		}

		await withMongoTimeout(
			db.collection('email_update_otps').deleteMany({ userId, email: newEmail }),
			5000,
			'email_update_otps delete'
		);

		const now = new Date().toISOString();
		const { error: updateErr } = await supabaseAdmin
			.from('users')
			.update({ email: newEmail, updated_at: now })
			.eq('id', userId);

		if (updateErr) {
			return json({ error: 'Failed to update email', details: updateErr.message }, { status: 500 });
		}

		await withMongoTimeout(
			db.collection('email_locks').updateOne(
				{ userId },
				{
					$set: {
						userId,
						locked: true,
						previousEmail: user.email,
						newEmail,
						lockedAt: now
					}
				},
				{ upsert: true }
			),
			5000,
			'email_locks upsert'
		);

		return json(
			{
				success: true,
				email: newEmail,
				emailLocked: true,
				user: {
					id: user.id,
					username: user.username,
					displayName: user.display_name,
					email: newEmail,
					emailLocked: true,
					profilePicture: user.profile_picture
				}
			},
			{ status: 200 }
		);
	} catch (err) {
		return json({ error: err?.message || 'Failed to update email' }, { status: 500 });
	}
}

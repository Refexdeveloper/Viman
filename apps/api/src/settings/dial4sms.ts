/**
 * Later OTP sends must call this path on SMS_BASE_URL.
 * The request uses SMS_API_KEY, SMS_CLIENT_ID, SMS_SENDER_ID, and SMS_TEMPLATE_ID.
 * The message must match the approved DLT template.
 * Do not log the request URL or body: the API key is a query parameter.
 * Notification logs store delivery status, not the OTP digits.
 */
export const DIAL4SMS_SEND_PATH = '/api/v2/SendSMS';

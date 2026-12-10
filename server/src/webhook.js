// Generic outbound webhook for "a question set was published" events.
// Point WEBHOOK_URL (in .env) at whatapi.in, a Zapier/Make catch hook, or
// any endpoint that can turn a POSTed JSON body into a WhatsApp/SMS send.
// No-ops silently if WEBHOOK_URL isn't set.
async function notifySetPublished({ domainName, subjectName, setNo, questionCount }) {
  const url = process.env.WEBHOOK_URL;
  if (!url) {
    console.log(`[webhook] (not sent — WEBHOOK_URL not configured) set ${setNo} published for ${subjectName}`);
    return { sent: false };
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'question_set_published',
        domain: domainName,
        subject: subjectName,
        setNo,
        questionCount,
        timestamp: new Date().toISOString(),
      }),
    });
    return { sent: res.ok };
  } catch (e) {
    console.error('[webhook] send failed:', e.message);
    return { sent: false, error: e.message };
  }
}

module.exports = { notifySetPublished };

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

// Both MIME alternatives come from the same copy. Inline styles also work
// in clients that discard the mobile media query or block external images.
function renderMail({ title, name, message, code, points = [], details = [], buttonText,
  buttonUrl, secondary, footer }) {
  const greeting = name && name.trim() ? `Hi ${name.trim()},` : "Hello,";
  const fields = details.filter(item => item && item.value != null && item.value !== "");
  const text = [
    title, greeting, message, code,
    points.map(point => "- " + point).join("\n"),
    fields.map(({ label, value }) => label + ": " + value).join("\n"),
    buttonUrl && buttonText + ": " + buttonUrl,
    secondary && secondary.label + ": " + secondary.url,
    footer, "SVVV Notes",
  ].filter(Boolean).join("\n\n");

  const e = escapeHtml;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${e(title)}</title>
  <style>
    @media screen and (max-width: 520px) {
      .outer { padding: 14px 8px !important; }
      .card { padding: 26px 20px !important; }
      .heading { font-size: 22px !important; line-height: 29px !important; }
      .field { display: block !important; width: auto !important; padding: 0 !important; }
      .label { padding-top: 10px !important; font-size: 13px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background:#f6f8fc;color:#202124;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#f6f8fc">
<tr><td class="outer" align="center" style="padding:36px 14px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#ffffff" style="max-width:548px;border:1px solid #dadce0;border-radius:16px;table-layout:fixed">
    <tr><td class="card" style="padding:34px 40px 32px;font:16px/25px Arial,Helvetica,sans-serif;color:#30343b;overflow-wrap:anywhere;word-break:break-word">
      <div style="text-align:center;font-size:20px;line-height:26px;letter-spacing:-0.6px;color:#5f6368"><strong style="color:#1967d2">SVVV</strong> Notes</div>
      <h1 class="heading" style="margin:15px 0 22px;padding:0 0 23px;border-bottom:1px solid #e1e5eb;text-align:center;font-size:25px;line-height:33px;letter-spacing:-0.5px;font-weight:500;color:#202124">${e(title)}</h1>
      <p style="margin:0 0 10px">${e(greeting)}</p>
      <p style="margin:0">${e(message)}</p>
      ${code ? `<div dir="ltr" style="background:#edf4ff;border-radius:10px;color:#174ea6;font:bold 32px/46px 'Courier New',monospace;text-align:center;letter-spacing:5px;padding:13px 0 13px 5px;margin:20px 0 0">${e(code)}</div>` : ""}
      ${points.length ? `<ul style="margin:12px 0 0;padding-left:22px">${points.map(point =>
        `<li style="padding-left:3px;margin:0 0 8px">${e(point)}</li>`).join("")}</ul>` : ""}
      ${fields.length ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin-top:14px;table-layout:fixed">
        ${fields.map(({ label, value }) => `<tr>
          <td class="field label" valign="top" width="30%" style="padding:5px 6px 5px 0;font:14px/22px Arial,sans-serif;color:#626974">${e(label)}</td>
          <td class="field" valign="top" style="padding:5px 0;font:15px/22px Arial,sans-serif;color:#202124;overflow-wrap:anywhere;word-break:break-word">${e(value).replace(/\r?\n/g, "<br>")}</td>
        </tr>`).join("")}
      </table>` : ""}
      ${buttonUrl ? `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:26px auto 0">
        <tr><td align="center" bgcolor="#0b57d0" style="border-radius:24px;mso-padding-alt:12px 24px">
          <a href="${e(buttonUrl)}" style="display:inline-block;border-radius:24px;padding:12px 24px;color:#fff;text-decoration:none;font:bold 14px/20px Arial,sans-serif">${e(buttonText)}</a>
        </td></tr>
      </table>` : ""}
      ${secondary ? `<p style="margin:14px 0 0;text-align:center;font-size:14px"><a href="${e(secondary.url)}" style="color:#1558b0">${e(secondary.label)}</a></p>` : ""}
      ${footer ? `<p style="clear:both;margin:23px 0 0;padding-top:17px;border-top:1px solid #e1e5eb;color:#5f6368;font:14px/21px Arial,sans-serif">${e(footer)}</p>` : ""}
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;
  return { html, text };
}

module.exports = { renderMail };

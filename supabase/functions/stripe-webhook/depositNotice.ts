export function adminRecipients(adminEmails: string, fallback: string): string[] {
  const listed = adminEmails
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes("@"));
  if (listed.length > 0) return [...new Set(listed)];
  const notify = fallback.trim().toLowerCase();
  return notify.includes("@") ? [notify] : [];
}

export function adminConnectMail(input: { origin: string; token: string; clientName: string }): { subject: string; html: string } {
  const origin = input.origin.replace(/\/$/, "");
  const link = input.token ? `${origin}/connect/${input.token}` : "";
  const name = input.clientName.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    subject: `Deposit paid — forward the mason link for ${input.clientName}`,
    html: `<h2>The design &amp; reservation deposit is paid</h2>
      <p>${name} has paid. Forward this link to the mason. It shows the client's name, email, and phone, plus the project brief, so both sides can get in touch.</p>
      ${link ? `<p><a href="${link}">Open the mason connected link</a></p>` : ""}
      <p>This is not the client project link. Do not send the client project link to the mason.</p>`,
  };
}

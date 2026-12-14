export function adminRecipients(adminEmails: string, fallback: string): string[] {
  const listed = adminEmails
    .split(/[\s,;]+/)
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.includes("@"));
  if (listed.length > 0) return [...new Set(listed)];
  const notify = fallback.trim().toLowerCase();
  return notify.includes("@") ? [notify] : [];
}

export function adminConnectMail(input: { origin: string; token: string; clientName: string; carpenterToken?: string }): { subject: string; html: string } {
  const origin = input.origin.replace(/\/$/, "");
  const link = input.token ? `${origin}/connect/${input.token}` : "";
  const carpenter = input.carpenterToken ? `${origin}/connect/${input.carpenterToken}` : "";
  const shown = input.clientName.trim() || "Homeowner";
  const name = shown.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    subject: `Project deposit paid — forward the trades link for ${shown}`,
    html: `<h2>The project deposit is paid</h2>
      <p>${name} has paid. Forward each link to that tradesperson. It shows the client's name, email, and phone, plus the project brief, so both sides can get in touch.</p>
      ${link ? `<p><a href="${link}">Open the mason connected link</a></p>` : ""}
      ${carpenter ? `<p><a href="${carpenter}">Open the carpenter connected link</a></p>` : ""}
      <p>This is not the client project link. Do not send the client project link to the mason or the carpenter.</p>`,
  };
}

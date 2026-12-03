export function validContactEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

export function validPhone(value: string): boolean {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 10 && digits.length <= 15;
}

export interface MasonContact {
  company: string;
  email: string;
  phone: string;
  address: string;
}

export function parseMasonContact(body: Record<string, unknown>): { ok: true; contact: MasonContact } | { ok: false; error: string } {
  const company = String(body.company ?? "").trim();
  const email = String(body.contactEmail ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").trim();
  const address = String(body.address ?? "").trim();
  if (company.length < 2) return { ok: false, error: "Enter your company name." };
  if (!validContactEmail(email)) return { ok: false, error: "Enter a valid contact email." };
  if (!validPhone(phone)) return { ok: false, error: "Enter a phone number with at least 10 digits." };
  if (address.length > 200) return { ok: false, error: "Shorten the address." };
  return {
    ok: true,
    contact: {
      company: company.slice(0, 120),
      email,
      phone: phone.slice(0, 40),
      address: address.slice(0, 200),
    },
  };
}

export interface TradeContact {
  role: "Mason" | "Carpenter";
  company: string;
  email: string;
  phone: string;
  address: string;
}

/** Client project pages stay blank until the deposit is paid. */
export function tradesForClient(paid: boolean, lead: Record<string, unknown>) {
  const blank = { tradesCompany: "", tradesName: "", tradesEmail: "", tradesPhone: "", tradesAddress: "", trades: [] as TradeContact[] };
  if (!paid) return blank;
  const company = String(lead.tradesperson_company || lead.tradesperson_name || "");
  const mason: TradeContact = {
    role: "Mason",
    company,
    email: String(lead.tradesperson_email || lead.mason_email || ""),
    phone: String(lead.tradesperson_phone || ""),
    address: String(lead.tradesperson_address || ""),
  };
  const trades = [mason];
  if (lead.mason_covers_timber === false && lead.carpenter_quoted_at) {
    trades.push({
      role: "Carpenter",
      company: String(lead.carpenter_company || ""),
      email: String(lead.carpenter_contact_email || ""),
      phone: String(lead.carpenter_phone || ""),
      address: String(lead.carpenter_address || ""),
    });
  }
  return {
    tradesCompany: company,
    tradesName: company,
    tradesEmail: mason.email,
    tradesPhone: mason.phone,
    tradesAddress: mason.address,
    trades,
  };
}

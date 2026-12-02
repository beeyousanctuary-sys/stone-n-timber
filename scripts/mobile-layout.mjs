import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';

const base = process.env.LAYOUT_BASE ?? 'http://127.0.0.1:4173';
const out = process.env.LAYOUT_OUT ?? '/opt/cursor/artifacts';
const chrome = process.env.CHROME_PATH ?? '/usr/local/bin/google-chrome';

await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: chrome, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

async function shot(name, width, height, url, prep) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: 'networkidle' });
  if (prep) await prep(page);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  await page.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  await page.close();
  if (overflow) throw new Error(`${name} overflows horizontally`);
  console.log(`${name} ok`);
}

await shot('mobile-390-form', 390, 844, `${base}/`, async (page) => {
  for (const label of ['Photo', 'Project', 'Colour', 'Send']) {
    if (!(await page.getByText(label, { exact: false }).count())) throw new Error(`step label missing: ${label}`);
  }
  const brand = await page.getByText('STONE', { exact: false }).count();
  if (!brand) throw new Error('the brand should be in the header');
});
await shot('mobile-390-custom-sqft', 390, 844, `${base}/`, async (page) => {
  await page.getByRole('button', { name: 'Custom', exact: true }).click();
  const field = page.getByLabel('Area (sq ft)');
  await field.click();
  await field.press('Control+A');
  await field.press('1');
  await field.press('2');
  await field.press('0');
  const mid = await field.inputValue();
  if (mid !== '120') throw new Error(`custom area changed while typing: ${mid}`);
  await field.press('Tab');
  const done = await field.inputValue();
  if (done !== '120') throw new Error(`custom area snapped after typing 120: ${done}`);
});
await shot('mobile-390-indoor', 390, 844, `${base}/`, async (page) => {
  await page.getByRole('button', { name: 'Indoor' }).click();
  const guidance = await page.getByText('Stand back so the whole fireplace wall is in frame, straight on, lights on.').count();
  if (!guidance) throw new Error('indoor photo guidance missing');
  const coverage = await page.getByRole('button', { name: 'Surround only' }).count();
  if (!coverage) throw new Error('indoor coverage options missing');
});
await shot('tablet-768-indoor', 768, 1024, `${base}/`, (page) => page.getByRole('button', { name: 'Indoor' }).click());
await shot('mobile-390-swatches', 390, 844, `${base}/`, (page) => page.getByRole('button', { name: 'Prefer a specific stone?' }).click());
await shot('mobile-390-result', 390, 844, `${base}/?preview=concept`, async (page) => {
  const deposit = await page.getByText('Design & reservation deposit', { exact: false }).count();
  const credit = await page.getByText('credited in full', { exact: false }).count();
  const fee = await page.getByText(/\bfee\b/i).count();
  if (!deposit || !credit || fee) throw new Error('the concept screen should show the 6% deposit before the brief is sent');
});
await shot('mobile-390-trades', 390, 844, `${base}/trades`, async (page) => {
  const code = await page.getByRole('button', { name: 'Use a 6-digit code instead' }).count();
  if (!code) throw new Error('trades sign-in should offer a 6-digit code');
});
await shot('tablet-768-form', 768, 1024, `${base}/`);
await shot('tablet-768-result', 768, 1024, `${base}/?preview=concept`);
await shot('tablet-768-trades', 768, 1024, `${base}/trades`);
await shot('mobile-390-admin-home', 390, 844, `${base}/admin`, async (page) => {
  const signIn = await page.getByRole('heading', { name: 'Admin sign in' }).count();
  const designer = await page.getByText('Design your backyard').count();
  if (!signIn || designer) throw new Error(' /admin should show sign-in, not the designer');
  await page.getByRole('button', { name: 'Use a 6-digit code instead' }).click();
  const field = await page.getByPlaceholder('6-digit code').count();
  if (!field) throw new Error('the admin sign-in should accept a 6-digit code');
});
await shot('tablet-768-admin-home', 768, 1024, `${base}/admin`);
await shot('mobile-390-admin', 390, 844, `${base}/admin/leads/preview`, async (page) => {
  const mason = await page.getByRole('button', { name: 'Copy mason quote link' }).count();
  const client = await page.getByRole('button', { name: 'Copy client project link' }).count();
  const connected = await page.getByRole('button', { name: 'Copy mason connected link' }).count();
  const help = await page.getByText('Send the mason link after assigning.').count();
  if (!mason || !client || !connected || !help) throw new Error('admin lead should offer copyable links');
  await page.getByRole('button', { name: 'Copy mason quote link' }).click();
});
await shot('mobile-390-quote', 390, 844, `${base}/quote/preview`, async (page) => {
  const header = await page.getByRole('heading', { name: 'Quote request: Patio, fire pit & pergola' }).count();
  const names = await page.getByText('Alex', { exact: true }).count();
  const detail = await page.getByText('250 sq ft', { exact: false }).count();
  if (!header || names !== 1 || detail !== 1) throw new Error('the quote header should be a short title, with the name and summary shown once');
  const submit = page.getByRole('button', { name: 'Submit quote' });
  if (await submit.isEnabled()) throw new Error('submit must wait for the partner terms');
  await page.getByRole('checkbox', { name: /I agree that, in exchange for this referred client/ }).check();
  if (await submit.isEnabled()) throw new Error('submit must wait for company, email, and phone');
  await page.getByLabel('Company name').fill('Harbour Stone Co.');
  await page.getByLabel('Contact email').fill('not-an-email');
  await page.getByLabel('Phone number').fill('250-555-0148');
  if (await submit.isEnabled()) throw new Error('submit must wait for a valid email');
  await page.getByLabel('Contact email').fill('jobs@harbourstone.example');
  if (await submit.isDisabled()) throw new Error('submit should enable after contact details and partner terms');
  await submit.click();
  const sent = await page.getByRole('heading', { name: 'Quote sent. Thank you.' }).count();
  const copy = await page.getByRole('button', { name: 'Copy client project link' }).count();
  const form = await page.getByText('Stone price (CAD)').count();
  const edit = await page.getByRole('button', { name: 'Edit quote' }).count();
  if (!sent || copy || form || !edit) throw new Error('the mason success panel must not include the client link');
});
await shot('mobile-390-project', 390, 844, `${base}/project/preview`, async (page) => {
  const mason = await page.getByText('Harbour Stone').count();
  const pay = await page.getByRole('button', { name: 'Pay $1,920 deposit' }).count();
  const credit = await page.getByText('$1,920 today comes off your local mason\'s final price').count();
  const disclosure = await page.getByText('credited in full toward that final price', { exact: false }).count();
  if (mason || !pay || !credit || !disclosure) throw new Error('the deposit button shows the amount, and the mason stays hidden until it is paid');
  await page.waitForFunction(() => {
    const imgs = [...document.querySelectorAll('img')];
    const before = imgs.find((img) => img.alt === 'Before');
    const design = imgs.find((img) => img.alt === 'Design');
    return Boolean(before && design && before.complete && design.complete && before.naturalWidth > 0 && design.naturalWidth > 0);
  });
});
await shot('mobile-390-paid', 390, 844, `${base}/project/paid`, async (page) => {
  const company = await page.getByText('Harbour Stone Co.').count();
  const email = await page.getByText('jobs@harbourstone.example').count();
  const phone = await page.getByText('250-555-0148').count();
  const address = await page.getByText('12 Wharf Street, Victoria').count();
  if (!company || !email || !phone || !address) throw new Error('after the deposit the client sees the mason contact');
});
await shot('mobile-390-connect', 390, 844, `${base}/connect/preview`, async (page) => {
  const email = await page.getByText('alex@example.com').count();
  const phone = await page.getByText('250-555-0100').count();
  const project = await page.getByRole('button', { name: 'Copy client project link' }).count();
  const heading = await page.getByRole('heading', { name: 'Alex Morgan' }).count();
  if (!email || !phone || !heading || project) throw new Error('the connected page shows the client and not the project link');
});
await shot('mobile-390-waiting', 390, 844, `${base}/project/waiting`, async (page) => {
  const heading = await page.getByRole('heading', { name: 'Your local mason is preparing your quote' }).count();
  const pay = await page.getByRole('button', { name: /Pay / }).count();
  if (!heading || pay) throw new Error('a new project should say a local mason is preparing the quote');
});
await shot('mobile-390-preparing', 390, 844, `${base}/project/preparing`, async (page) => {
  const waiting = await page.getByText('Your mason has sent a quote, final review in progress').count();
  const deposit = await page.getByRole('button', { name: 'Pay deposit to lock in your project' }).count();
  const confirmed = await page.getByText('$32,000').count();
  const timber = await page.getByText('Timber work:').count();
  if (!waiting || deposit || confirmed || !timber) {
    throw new Error('a quote in progress should show the estimate only');
  }
});
await shot('tablet-768-admin', 768, 1024, `${base}/admin/leads/preview`);
await shot('tablet-768-quote', 768, 1024, `${base}/quote/preview`);
await shot('tablet-768-project', 768, 1024, `${base}/project/preview`);
await shot('desktop-1280-form', 1280, 800, `${base}/`);
await shot('desktop-1280-quote', 1280, 800, `${base}/quote/preview`);
await shot('desktop-1280-project', 1280, 800, `${base}/project/preview`);

async function stickyCovers(name, width, height, url) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.scrollTo(0, 640));
  const covered = await page.evaluate(() => {
    const header = document.querySelector('header');
    if (!header) return false;
    const box = header.getBoundingClientRect();
    const hit = document.elementFromPoint(Math.min(24, window.innerWidth / 2), Math.max(4, box.top + 4));
    const style = getComputedStyle(header);
    const opaque = style.backgroundColor === 'rgb(11, 12, 14)';
    return header.contains(hit) && style.position === 'sticky' && opaque && box.top <= 1;
  });
  await page.screenshot({ path: `${out}/${name}.png` });
  await page.close();
  if (!covered) throw new Error(`${name}: sticky header does not cover the content beneath it`);
  console.log(`${name} ok`);
}
await stickyCovers('mobile-390-sticky', 390, 844, `${base}/`);
await stickyCovers('desktop-1280-sticky', 1280, 800, `${base}/?preview=concept`);
await browser.close();

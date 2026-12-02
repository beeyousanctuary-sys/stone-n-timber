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
await shot('mobile-390-indoor', 390, 844, `${base}/`, async (page) => {
  await page.getByRole('button', { name: 'Indoor' }).click();
  const guidance = await page.getByText('Stand back so the whole fireplace wall is in frame, straight on, lights on.').count();
  if (!guidance) throw new Error('indoor photo guidance missing');
  const coverage = await page.getByRole('button', { name: 'Surround only' }).count();
  if (!coverage) throw new Error('indoor coverage options missing');
});
await shot('tablet-768-indoor', 768, 1024, `${base}/`, (page) => page.getByRole('button', { name: 'Indoor' }).click());
await shot('mobile-390-swatches', 390, 844, `${base}/`, (page) => page.getByRole('button', { name: 'Prefer a specific stone?' }).click());
await shot('mobile-390-result', 390, 844, `${base}/?preview=concept`);
await shot('mobile-390-trades', 390, 844, `${base}/trades`);
await shot('tablet-768-form', 768, 1024, `${base}/`);
await shot('tablet-768-result', 768, 1024, `${base}/?preview=concept`);
await shot('tablet-768-trades', 768, 1024, `${base}/trades`);
await shot('mobile-390-admin-home', 390, 844, `${base}/admin`, async (page) => {
  const signIn = await page.getByRole('heading', { name: 'Admin sign in' }).count();
  const designer = await page.getByText('Design your backyard').count();
  if (!signIn || designer) throw new Error(' /admin should show sign-in, not the designer');
});
await shot('tablet-768-admin-home', 768, 1024, `${base}/admin`);
await shot('mobile-390-admin', 390, 844, `${base}/admin/leads/preview`, async (page) => {
  const mason = await page.getByRole('button', { name: 'Copy mason quote link' }).count();
  const client = await page.getByRole('button', { name: 'Copy client project link' }).count();
  const help = await page.getByText('Send the mason link after assigning.').count();
  if (!mason || !client || !help) throw new Error('admin lead should offer copyable links');
  await page.getByRole('button', { name: 'Copy mason quote link' }).click();
});
await shot('mobile-390-quote', 390, 844, `${base}/quote/preview`, async (page) => {
  const header = await page.getByRole('heading', { name: 'Quote request: Patio, fire pit & pergola' }).count();
  const names = await page.getByText('Alex', { exact: true }).count();
  const detail = await page.getByText('250 sq ft', { exact: false }).count();
  if (!header || names !== 1 || detail !== 1) throw new Error('the quote header should be a short title, with the name and summary shown once');
  const referralLine = await page.getByText('Clients you send through your link: 3% instead of 6%.').count();
  if (!referralLine) throw new Error('the mason quote should explain the referral rate');
  await page.getByRole('button', { name: 'Submit quote' }).click();
  const sent = await page.getByRole('heading', { name: 'Quote sent' }).count();
  const sub = await page.getByText("We'll let you know when the client books.").count();
  const form = await page.getByText('Stone price (CAD)').count();
  const edit = await page.getByRole('button', { name: 'Edit quote' }).count();
  if (!sent || !sub || form || !edit) throw new Error('submitting a quote should replace the form with a success state');
});
async function depositLocked(page) {
  const pay = page.getByRole('button', { name: 'Pay deposit to lock in your project' });
  if (await pay.isEnabled()) throw new Error('the deposit button must stay disabled until the policy is accepted');
  await page.getByRole('checkbox', { name: 'I have read and agree to the deposit and credit policy.' }).check();
  if (await pay.isDisabled()) throw new Error('the deposit button should enable after the policy is accepted');
}
await shot('mobile-390-project', 390, 844, `${base}/project/preview`, depositLocked);
await shot('mobile-390-preparing', 390, 844, `${base}/project/preparing`, async (page) => {
  const waiting = await page.getByText('Your mason is preparing your quote').count();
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
await shot('desktop-1280-project', 1280, 800, `${base}/project/preview`, depositLocked);
await shot('mobile-390-policy', 390, 844, `${base}/refund-policy`, async (page) => {
  const text = await page.getByText('Your deposit is credited in full toward your total.').count();
  const designer = await page.getByText('Design your backyard').count();
  if (!text || designer) throw new Error('the refund policy page should show the deposit policy');
});
await shot('desktop-1280-policy', 1280, 800, `${base}/refund-policy`);
await shot('mobile-390-sources', 390, 844, `${base}/admin/sources`, async (page) => {
  const signIn = await page.getByRole('heading', { name: 'Admin sign in' }).count();
  const designer = await page.getByText('Design your backyard').count();
  if (!signIn || designer) throw new Error('/admin/sources should show admin sign-in');
});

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

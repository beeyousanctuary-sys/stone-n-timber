import { computeCommission, STONE_TIMBER_FEE } from '../src/lib/commissionMath.ts';

function assertEqual(label: string, actual: number, expected: number) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

const quote = 1_200_000; // $12,000.00
const result = computeCommission(quote, STONE_TIMBER_FEE.clientBps, STONE_TIMBER_FEE.partnerBps);

assertEqual('clientFeeCents', result.clientFeeCents, 72_000);
assertEqual('partnerFeeCents', result.partnerFeeCents, 72_000);
assertEqual('clientTotalCents', result.clientTotalCents, 1_272_000);
assertEqual('depositCents', result.depositCents, 72_000);
assertEqual('dueCents', result.dueCents, 1_200_000);
assertEqual('grossCents', result.grossCents, 144_000);
assertEqual('partnerNetCents', result.partnerNetCents, 1_128_000);

if (STONE_TIMBER_FEE.founding !== false) throw new Error('founding rate must be off');
if (STONE_TIMBER_FEE.remit !== 'after_signing') throw new Error('remit must be after_signing');

console.log('acceptance-checks: $12,000 quote → 720/720/12,720/720/12,000/gross 1,440 OK');

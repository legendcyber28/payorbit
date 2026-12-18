// Runs the whole escrow flow on Stellar testnet and prints verifiable hashes.
import { Keypair } from '@stellar/stellar-sdk';
import { writeFile, mkdir } from 'node:fs/promises';
import {
  balanceIdFromTx,
  balanceState,
  claimMilestone,
  explorerLink,
  fundWithFriendbot,
  lockMilestone,
  reclaimMilestone,
} from '../src/stellar.js';

const log = (...a) => console.log(...a);

async function main() {
  const client = Keypair.random();
  const freelancer = Keypair.random();
  log('client    ', client.publicKey());
  log('freelancer', freelancer.publicKey());

  await fundWithFriendbot(client.publicKey());
  await fundWithFriendbot(freelancer.publicKey());
  log('both accounts funded on testnet');

  const dueSoon = new Date(Date.now() + 3 * 24 * 3600 * 1000).toISOString();

  const ms1 = await lockMilestone({
    clientKeypair: client,
    freelancerPublic: freelancer.publicKey(),
    amount: 25,
    dueDate: dueSoon,
  });
  const ms1Balance = await balanceIdFromTx(ms1.hash);
  log('milestone 1 locked  tx', ms1.hash, '->', explorerLink('tx', ms1.hash));
  log('  balance', ms1Balance);

  const ms2 = await lockMilestone({
    clientKeypair: client,
    freelancerPublic: freelancer.publicKey(),
    amount: 15,
    dueDate: dueSoon,
  });
  const ms2Balance = await balanceIdFromTx(ms2.hash);
  log('milestone 2 locked  tx', ms2.hash);

  const claimed = await claimMilestone({ freelancerKeypair: freelancer, balanceId: ms1Balance });
  log('milestone 1 claimed by freelancer  tx', claimed.hash, '->', explorerLink('tx', claimed.hash));
  log('  balance after claim:', await balanceState(ms1Balance));

  let reclaimGuard = 'allowed';
  try {
    await reclaimMilestone({ clientKeypair: client, balanceId: ms2Balance });
  } catch (err) {
    reclaimGuard = err?.response?.data?.extras?.result_codes?.operations?.[0] || 'rejected';
  }
  log('client reclaim before due date ->', reclaimGuard, '(expected: rejected by the predicate)');

  const out = {
    ranAt: new Date().toISOString(),
    network: 'testnet',
    client: client.publicKey(),
    freelancer: freelancer.publicKey(),
    milestones: [
      { amount: '25', lockTx: ms1.hash, balanceId: ms1Balance, claimedTx: claimed.hash },
      { amount: '15', lockTx: ms2.hash, balanceId: ms2Balance, reclaimBeforeDue: reclaimGuard },
    ],
  };
  await mkdir('data', { recursive: true });
  await writeFile('data/demo-output.json', JSON.stringify(out, null, 2));
  log('wrote data/demo-output.json');
}

main().catch((err) => {
  console.error('demo failed:', err.message);
  process.exit(1);
});

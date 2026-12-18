import {
  Asset,
  Claimant,
  Horizon,
  Keypair,
  Networks,
  Operation,
  TransactionBuilder,
  BASE_FEE,
} from '@stellar/stellar-sdk';
import { config } from './config.js';

export const server = new Horizon.Server(config.horizonUrl);
export const networkPassphrase =
  config.network === 'public' ? Networks.PUBLIC : Networks.TESTNET;

export const NATIVE = Asset.native();

/** Fund a testnet account through Friendbot. No-op on public network. */
export async function fundWithFriendbot(publicKey) {
  if (config.network === 'public') throw new Error('friendbot is testnet only');
  const res = await fetch(`https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`);
  if (!res.ok && res.status !== 400) {
    throw new Error(`friendbot failed: ${res.status}`);
  }
  return true;
}

/**
 * Predicate that lets the client reclaim only after the due date plus grace.
 * We build "not before <time>" so the balance is reclaimable from that moment on.
 */
export function reclaimPredicate(dueDateIso, graceHours = config.reclaimGraceHours) {
  const when = new Date(new Date(dueDateIso).getTime() + graceHours * 3600 * 1000);
  return Claimant.predicateNot(
    Claimant.predicateBeforeAbsoluteTime(String(Math.floor(when.getTime() / 1000)))
  );
}

/** Freelancers can claim a milestone the moment it is funded. */
export function claimPredicate() {
  return Claimant.predicateUnconditional();
}

/**
 * Lock one milestone amount into a claimable balance.
 * The freelancer can claim immediately; the client can take it back after the due date.
 */
export async function lockMilestone({ clientKeypair, freelancerPublic, amount, dueDate, graceHours }) {
  const account = await server.loadAccount(clientKeypair.publicKey());
  const claimants = [
    new Claimant(freelancerPublic, claimPredicate()),
    new Claimant(clientKeypair.publicKey(), reclaimPredicate(dueDate, graceHours)),
  ];

  const tx = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase,
  })
    .addOperation(
      Operation.createClaimableBalance({
        asset: NATIVE,
        amount: String(amount),
        claimants,
      })
    )
    .setTimeout(60)
    .build();

  tx.sign(clientKeypair);
  const res = await server.submitTransaction(tx);
  return { hash: res.hash, ledger: res.ledger };
}

/** Find the balance id the transaction created, by reading its effects. */
export async function balanceIdFromTx(hash) {
  const effects = await server.effects().forTransaction(hash).call();
  for (const effect of effects.records) {
    if (effect.type === 'claimable_balance_created' && effect.balance_id) {
      return effect.balance_id;
    }
  }
  return null;
}

export async function claimMilestone({ freelancerKeypair, balanceId }) {
  const account = await server.loadAccount(freelancerKeypair.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase })
    .addOperation(Operation.claimClaimableBalance({ balanceId }))
    .setTimeout(60)
    .build();
  tx.sign(freelancerKeypair);
  const res = await server.submitTransaction(tx);
  return { hash: res.hash, ledger: res.ledger };
}

export async function reclaimMilestone({ clientKeypair, balanceId }) {
  const account = await server.loadAccount(clientKeypair.publicKey());
  const tx = new TransactionBuilder(account, { fee: BASE_FEE, networkPassphrase })
    .addOperation(Operation.claimClaimableBalance({ balanceId }))
    .setTimeout(60)
    .build();
  tx.sign(clientKeypair);
  const res = await server.submitTransaction(tx);
  return { hash: res.hash, ledger: res.ledger };
}

/** Read the live state of a claimable balance straight from Horizon. */
export async function balanceState(balanceId) {
  try {
    const b = await server.claimableBalances().claimableBalance(balanceId).call();
    return {
      id: b.id,
      amount: b.amount,
      asset: b.asset,
      claimants: b.claimants.map((c) => c.destination),
      sponsor: b.sponsor,
    };
  } catch (err) {
    if (err?.response?.status === 404) return null;
    throw err;
  }
}

export function explorerLink(kind, id) {
  const base =
    config.network === 'public'
      ? 'https://stellar.expert/explorer/public'
      : 'https://stellar.expert/explorer/testnet';
  return `${base}/${kind}/${id}`;
}

export function keypairFromSecret(secret) {
  if (!secret) throw new Error('missing secret key');
  return Keypair.fromSecret(secret);
}

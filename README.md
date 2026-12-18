# PayOrbit

Milestone escrow for freelance work, settled on Stellar.

A client and a freelancer agree on milestones. The client locks each milestone amount into a Stellar
claimable balance. The freelancer claims a milestone as soon as the work is approved, and if they never
do, the client takes the money back after the due date. No platform holds the money, and settlement is
a Stellar transaction that costs a fraction of a cent and confirms in about five seconds.

I built this because I work support shifts and take freelance work on the side, and getting paid across
borders is the part that always goes wrong: the client wants proof first, the freelancer wants money
first, and a bank transfer costs more than the small milestone is worth.

## How it works

Each milestone is one native Stellar claimable balance with two claimants:

- **Freelancer**: unconditional predicate, so they can claim the moment the client funds it.
- **Client**: `NOT before_absolute_time(due date + 24h)`, so the client can only reclaim once the
  milestone is late. Before that the network itself rejects the reclaim with `op_cannot_claim`.

That gives both sides something real: the freelancer knows the money exists on-chain before starting,
and the client knows an undelivered milestone comes back automatically. No custodian, no dispute desk.

## What runs on Stellar

Testnet transactions from the demo script (`npm run demo`) and the API test run:

| Step | Transaction |
| --- | --- |
| Lock milestone 1 (25 XLM) | `b58f3431d2abfe3b175c46b43071c859d183ab9997145b75776f464555879035` |
| Lock milestone 2 (15 XLM) | `36752fb5b9d12e9da1817f6e9a52ee67dcce2617a7dc1b661a9b7fc2c6d95e3a` |
| Freelancer claims milestone 1 | `d226e33910db96f5f7a893203b1ffb3e13554ffbb534897aa12f5ffb5b75820e` |
| Client reclaim before due date | refused by the network: `op_cannot_claim` |

From the API run:

| Step | Transaction |
| --- | --- |
| Lock milestone 1 (20 XLM) | `f23f3e1dc60d599c5726027f18c95c2f0b38132aabbf37a4aff90888b238a48b` |
| Freelancer claims it | `62e7a4cf155a5e537156b1ef1a626468d0fb9ff4f9cc39964634eadec439bf24` |

Explorer: `https://stellar.expert/explorer/testnet/tx/<hash>`

Claimable balance id for the demo milestone 1:
`00000000f16e58d2e27d5f227e8d2653ceb505714e1ff7bb5bdc1d179ba1ddcabe24e935`

## Live demo

https://payorbit-qu11.onrender.com

It runs on a free Render instance, so the first load after a quiet period can take 30-60 seconds while the
instance wakes up. If the page hangs on the first try, give it a moment and reload.

## How to run

```bash
npm install
cp .env.example .env      # then fill CLIENT_SECRET and FREELANCER_SECRET
npm start                 # http://localhost:3000
```

Generate two testnet keypairs and fund them:

```bash
node -e "import('@stellar/stellar-sdk').then(({Keypair})=>{const k=Keypair.random();console.log(k.publicKey(), k.secret())})"
curl "https://friendbot.stellar.org?addr=<PUBLIC_KEY>"
```

Then open the page, paste the freelancer address, add milestones and lock funds. The app shows each
milestone with its lock transaction and lets the freelancer claim or the client reclaim.

Run the whole flow from the terminal instead:

```bash
npm run demo     # creates two funded accounts, locks two milestones, claims one, proves reclaim is blocked
npm test         # input validation and predicate maths
```

## API

| Method | Path | What it does |
| --- | --- | --- |
| GET | `/api/health` | network and liveness |
| GET | `/api/config` | client and freelancer public keys in use |
| GET | `/api/deals` | all deals |
| GET | `/api/deals/:id` | one deal, with milestone state refreshed from Horizon |
| POST | `/api/deals` | `{ freelancer, milestones: [{ title, amount, dueDate }], graceHours? }`, locks funds with the server key |
| POST | `/api/deals/record` | a deal the browser already signed: `{ client, freelancer, graceHours?, milestones: [{ title, amount, dueDate, lockTx, balanceId }] }` |
| POST | `/api/deals/:id/milestones/:milestoneId/claim` | freelancer claims a milestone |
| POST | `/api/deals/:id/milestones/:milestoneId/reclaim` | client reclaims after the due date |

## What is finished and what is not

Finished and verified on testnet: locking funds per milestone, claiming, the reclaim time guard,
refreshing state from Horizon, input validation, and the demo script.

Not finished:

- Two signing modes. `scripts/demo.js` and the default form use server-side keys from `.env` so the
  flow can run unattended. Tick "Sign with my wallet (Freighter)" and the page builds each claimable
  balance itself, signs it in the Freighter extension, submits it to Horizon and only then posts the
  result to `/api/deals/record`; on that path the server never sees a secret. The wallet path needs
  Freighter installed and set to testnet. It is the one piece I could not exercise end to end without
  a browser wallet, so treat it as the next thing to verify.
- Testnet only. Nothing has run on mainnet and no real money is involved.
- Amounts are native XLM. USDC would need a trustline step per account, which is not built.
- One reclaim window per deal, set in the form (1-168 hours after the due date, default 24). The
  server clamps it and the same number goes into the claimable balance predicate. No partial
  releases, no arbitration.

## Stack

Node 22, Express, `@stellar/stellar-sdk`, plain HTML/CSS/JS front end, JSON file store. No database,
no build step.

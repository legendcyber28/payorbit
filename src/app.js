import express from 'express';
import path from 'node:path';
import { config } from './config.js';
import { validateDealInput, validateGraceHours, validateRecordedDeal } from './validate.js';
import { getDeal, listDeals, newId, saveDeal } from './store.js';
import {
  balanceIdFromTx,
  balanceState,
  claimMilestone,
  explorerLink,
  fundWithFriendbot,
  keypairFromSecret,
  lockMilestone,
  reclaimMilestone,
} from './stellar.js';

const app = express();
app.use(express.json({ limit: '100kb' }));
app.use(express.static(path.join(process.cwd(), 'web')));

function clientKeypair() {
  return keypairFromSecret(config.clientSecret);
}
function freelancerKeypair() {
  return keypairFromSecret(config.freelancerSecret);
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, network: config.network });
});

app.get('/api/config', (req, res) => {
  res.json({
    network: config.network,
    client: config.clientSecret ? clientKeypair().publicKey() : null,
    freelancer: config.freelancerSecret ? freelancerKeypair().publicKey() : null,
  });
});

app.get('/api/deals', async (req, res, next) => {
  try {
    res.json({ deals: await listDeals() });
  } catch (err) {
    next(err);
  }
});

app.get('/api/deals/:id', async (req, res, next) => {
  try {
    const deal = await getDeal(req.params.id);
    if (!deal) return res.status(404).json({ error: 'deal not found' });

    // Refresh each milestone from Horizon so the page shows chain truth, not our cache.
    for (const m of deal.milestones) {
      if (!m.balanceId) continue;
      const state = await balanceState(m.balanceId);
      m.onChain = state
        ? { amount: state.amount, claimants: state.claimants }
        : null;
      m.status = state ? 'locked' : m.claimedBy ? m.status : 'released';
    }
    res.json({ deal });
  } catch (err) {
    next(err);
  }
});

app.post('/api/deals', async (req, res, next) => {
  try {
    const errors = validateDealInput(req.body);
    if (errors.length) return res.status(400).json({ errors });

    const client = clientKeypair();
    const deal = {
      id: newId(),
      createdAt: new Date().toISOString(),
      client: client.publicKey(),
      freelancer: req.body.freelancer,
      milestones: [],
    };

    const grace = req.body.graceHours === undefined ? undefined : validateGraceHours(req.body.graceHours).hours;
    for (const m of req.body.milestones) {
      const locked = await lockMilestone({
        clientKeypair: client,
        freelancerPublic: req.body.freelancer,
        amount: m.amount,
        dueDate: m.dueDate,
        graceHours: grace,
      });
      const balanceId = await balanceIdFromTx(locked.hash);
      deal.milestones.push({
        id: newId('ms'),
        title: m.title.trim(),
        amount: String(m.amount),
        dueDate: new Date(m.dueDate).toISOString(),
        balanceId,
        lockTx: locked.hash,
        lockExplorer: explorerLink('tx', locked.hash),
        balanceExplorer: balanceId ? explorerLink('claimable-balance', balanceId) : null,
        status: 'locked',
        claimedBy: null,
      });
    }

    deal.graceHours = grace ?? config.reclaimGraceHours;
    await saveDeal(deal);
    res.status(201).json({ deal });
  } catch (err) {
    next(err);
  }
});


/**
 * Store a deal the browser already built and signed with Freighter.
 * The server never sees a secret key on this path; it only checks the shape of what
 * the page reports and keeps it so the UI can render the deal later.
 */
app.post('/api/deals/record', async (req, res, next) => {
  try {
    const errors = validateRecordedDeal(req.body);
    if (errors.length) return res.status(400).json({ errors });

    const grace = req.body.graceHours === undefined
      ? config.reclaimGraceHours
      : validateGraceHours(req.body.graceHours).hours;

    const deal = {
      id: newId(),
      createdAt: new Date().toISOString(),
      client: req.body.client,
      freelancer: req.body.freelancer,
      graceHours: grace,
      signingMode: 'wallet',
      milestones: req.body.milestones.map((m) => ({
        id: newId('ms'),
        title: m.title.trim(),
        amount: String(m.amount),
        dueDate: new Date(m.dueDate).toISOString(),
        balanceId: m.balanceId,
        lockTx: m.lockTx,
        lockExplorer: explorerLink('tx', m.lockTx),
        balanceExplorer: explorerLink('claimable-balance', m.balanceId),
        status: 'locked',
        claimedBy: null,
      })),
    };
    await saveDeal(deal);
    res.status(201).json({ deal });
  } catch (err) {
    next(err);
  }
});

app.post('/api/deals/:id/milestones/:milestoneId/claim', async (req, res, next) => {
  try {
    const deal = await getDeal(req.params.id);
    if (!deal) return res.status(404).json({ error: 'deal not found' });
    const m = deal.milestones.find((x) => x.id === req.params.milestoneId);
    if (!m) return res.status(404).json({ error: 'milestone not found' });
    if (m.claimedBy) return res.status(409).json({ error: `already claimed by ${m.claimedBy}` });

    const freelancer = freelancerKeypair();
    if (freelancer.publicKey() !== deal.freelancer) {
      return res.status(403).json({ error: 'server key is not the freelancer on this deal' });
    }
    const out = await claimMilestone({ freelancerKeypair: freelancer, balanceId: m.balanceId });
    m.claimedBy = 'freelancer';
    m.status = 'paid';
    m.claimTx = out.hash;
    m.claimExplorer = explorerLink('tx', out.hash);
    await saveDeal(deal);
    res.json({ deal, tx: out.hash });
  } catch (err) {
    next(err);
  }
});

app.post('/api/deals/:id/milestones/:milestoneId/reclaim', async (req, res, next) => {
  try {
    const deal = await getDeal(req.params.id);
    if (!deal) return res.status(404).json({ error: 'deal not found' });
    const m = deal.milestones.find((x) => x.id === req.params.milestoneId);
    if (!m) return res.status(404).json({ error: 'milestone not found' });
    if (m.claimedBy) return res.status(409).json({ error: `already claimed by ${m.claimedBy}` });

    const out = await reclaimMilestone({ clientKeypair: clientKeypair(), balanceId: m.balanceId });
    m.claimedBy = 'client';
    m.status = 'reclaimed';
    m.claimTx = out.hash;
    m.claimExplorer = explorerLink('tx', out.hash);
    await saveDeal(deal);
    res.json({ deal, tx: out.hash });
  } catch (err) {
    // Horizon returns 400 when the reclaim predicate is not satisfied yet.
    const detail = err?.response?.data?.extras?.result_codes?.operations || err.message;
    res.status(409).json({ error: 'reclaim not allowed yet', detail });
  }
});

app.post('/api/demo/fund', async (req, res, next) => {
  try {
    const kp = req.body?.role === 'freelancer' ? freelancerKeypair() : clientKeypair();
    await fundWithFriendbot(kp.publicKey());
    res.json({ funded: kp.publicKey() });
  } catch (err) {
    next(err);
  }
});

app.use((err, req, res, next) => {
  console.error(err.message);
  res.status(500).json({ error: err.message });
});

app.listen(config.port, () => {
  console.log(`PayOrbit on http://localhost:${config.port} (${config.network})`);
});

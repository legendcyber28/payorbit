const $ = (sel) => document.querySelector(sel);

async function api(path, options) {
  const res = await fetch(path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || body.errors?.join(', ') || res.statusText);
  return body;
}

function short(key) {
  return key ? `${key.slice(0, 6)}…${key.slice(-6)}` : '';
}

/* Wallet mode is loaded lazily so the server-signed demo path keeps working without it. */
let wallet = null;

async function ensureWallet() {
  if (wallet) return wallet;
  const sdk = await import('https://esm.sh/@stellar/stellar-sdk@13.1.0');
  const freighter = (await import('https://esm.sh/@stellar/freighter-api@4.0.0')).default;
  const access = await freighter.requestAccess();
  if (access.error) throw new Error(access.error);
  wallet = { sdk, freighter, publicKey: access.publicKey };
  $('#wallet-state').textContent = `wallet ${short(access.publicKey)}`;
  return wallet;
}

async function loadConfig() {
  try {
    const cfg = await api('/api/config');
    $('#net').textContent = `network: ${cfg.network} · server key ${short(cfg.client)} · freelancer ${short(cfg.freelancer)}`;
  } catch (err) {
    $('#net').textContent = `config error: ${err.message}`;
  }
}

function milestoneRow() {
  const row = document.createElement('div');
  row.className = 'milestone-row';
  row.innerHTML = `
    <input name="title" placeholder="Milestone title" required />
    <input name="amount" type="number" min="1" step="1" placeholder="XLM" required />
    <input name="dueDate" type="date" required />`;
  return row;
}

function readForm(form) {
  const rows = [...form.querySelectorAll('.milestone-row')];
  return {
    freelancer: $('#freelancer').value.trim(),
    graceHours: Number($('#graceHours').value),
    milestones: rows.map((row) => ({
      title: row.querySelector('[name=title]').value,
      amount: Number(row.querySelector('[name=amount]').value),
      dueDate: new Date(row.querySelector('[name=dueDate]').value).toISOString(),
    })),
  };
}

/** Build each claimable balance in the page, sign it in Freighter, submit, then record it. */
async function lockWithWallet(input) {
  const { sdk, freighter, publicKey } = await ensureWallet();
  const server = new sdk.Horizon.Server('https://horizon-testnet.stellar.org');
  const networkPassphrase = sdk.Networks.TESTNET;
  const recorded = [];

  for (const m of input.milestones) {
    const account = await server.loadAccount(publicKey);
    const reclaimAt = Math.floor(
      (new Date(m.dueDate).getTime() + input.graceHours * 3600 * 1000) / 1000
    );
    const tx = new sdk.TransactionBuilder(account, { fee: sdk.BASE_FEE, networkPassphrase })
      .addOperation(
        sdk.Operation.createClaimableBalance({
          asset: sdk.Asset.native(),
          amount: String(m.amount),
          claimants: [
            new sdk.Claimant(input.freelancer, sdk.Claimant.predicateUnconditional()),
            new sdk.Claimant(
              publicKey,
              sdk.Claimant.predicateNot(
                sdk.Claimant.predicateBeforeAbsoluteTime(String(reclaimAt))
              )
            ),
          ],
        })
      )
      .setTimeout(120)
      .build();

    const signed = await freighter.signTransaction(tx.toXDR(), { networkPassphrase });
    if (signed.error) throw new Error(signed.error);
    const submitted = await server.submitTransaction(
      sdk.TransactionBuilder.fromXDR(signed.signedTxXdr, networkPassphrase)
    );
    const effects = await server.effects().forTransaction(submitted.hash).call();
    const created = effects.records.find((e) => e.type === 'claimable_balance_created');
    recorded.push({ ...m, lockTx: submitted.hash, balanceId: created.balance_id });
  }

  return api('/api/deals/record', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client: publicKey, ...input, milestones: recorded }),
  });
}

async function createDeal(event) {
  event.preventDefault();
  const form = event.target;
  const btn = $('#submit-deal');
  const input = readForm(form);
  btn.disabled = true;
  btn.textContent = 'Locking…';
  try {
    if ($('#wallet-mode').checked) {
      await lockWithWallet(input);
    } else {
      await api('/api/deals', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(input),
      });
    }
    form.reset();
    form.querySelectorAll('.milestone-row').forEach((row, i) => { if (i > 0) row.remove(); });
    await loadDeals();
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Lock funds in escrow';
  }
}

function renderDeal(deal) {
  const wrap = document.createElement('div');
  wrap.className = 'deal';
  wrap.innerHTML = `
    <div class="deal-head">
      <span>deal ${deal.id} · ${new Date(deal.createdAt).toLocaleString()}${deal.signingMode === 'wallet' ? ' · wallet-signed' : ''}</span>
      <span>client ${short(deal.client)} → freelancer ${short(deal.freelancer)}</span>
    </div>`;
  for (const m of deal.milestones) {
    const row = document.createElement('div');
    row.className = 'ms';
    row.innerHTML = `
      <span>${m.title}</span>
      <span>${m.amount} XLM</span>
      <span class="badge ${m.status}">${m.status}</span>
      <span></span>`;
    const actions = row.lastElementChild;
    if (m.status === 'locked' && deal.signingMode !== 'wallet') {
      const claim = document.createElement('button');
      claim.className = 'small';
      claim.textContent = 'Freelancer claims';
      claim.onclick = () => act(deal.id, m.id, 'claim', claim);
      const reclaim = document.createElement('button');
      reclaim.className = 'small ghost';
      reclaim.textContent = 'Client reclaims';
      reclaim.onclick = () => act(deal.id, m.id, 'reclaim', reclaim);
      actions.append(claim, reclaim);
    }
    if (m.claimExplorer) {
      const link = document.createElement('a');
      link.href = m.claimExplorer;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'tx ↗';
      link.style.marginLeft = '8px';
      actions.append(link);
    } else if (m.lockExplorer) {
      const link = document.createElement('a');
      link.href = m.lockExplorer;
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = 'lock tx ↗';
      link.style.marginLeft = '8px';
      actions.append(link);
    }
    wrap.append(row);
  }
  return wrap;
}

async function act(dealId, milestoneId, action, btn) {
  btn.disabled = true;
  try {
    await api(`/api/deals/${dealId}/milestones/${milestoneId}/${action}`, { method: 'POST' });
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    await loadDeals();
  }
}

async function loadDeals() {
  const box = $('#deals');
  try {
    const { deals } = await api('/api/deals');
    box.innerHTML = '';
    if (!deals.length) {
      box.innerHTML = '<p class="hint">No deals yet. Create one above.</p>';
      return;
    }
    for (const deal of deals) {
      const full = await api(`/api/deals/${deal.id}`);
      box.append(renderDeal(full.deal));
    }
  } catch (err) {
    box.innerHTML = `<p class="hint">Could not load deals: ${err.message}</p>`;
  }
}

$('#add-milestone').addEventListener('click', () => {
  $('#milestones').append(milestoneRow());
});
$('#deal-form').addEventListener('submit', createDeal);
$('#wallet-mode').addEventListener('change', async (e) => {
  if (!e.target.checked) return;
  try {
    await ensureWallet();
  } catch (err) {
    e.target.checked = false;
    $('#wallet-state').textContent = `wallet error: ${err.message}`;
  }
});

loadConfig();
loadDeals();

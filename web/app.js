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

async function loadConfig() {
  try {
    const cfg = await api('/api/config');
    $('#net').textContent = `network: ${cfg.network} · client ${short(cfg.client)} · freelancer ${short(cfg.freelancer)}`;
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

async function createDeal(event) {
  event.preventDefault();
  const form = event.target;
  const rows = [...form.querySelectorAll('.milestone-row')];
  const milestones = rows.map((row) => ({
    title: row.querySelector('[name=title]').value,
    amount: Number(row.querySelector('[name=amount]').value),
    dueDate: new Date(row.querySelector('[name=dueDate]').value).toISOString(),
  }));
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Locking…';
  try {
    await api('/api/deals', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ freelancer: $('#freelancer').value.trim(), milestones }),
    });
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
      <span>deal ${deal.id} · ${new Date(deal.createdAt).toLocaleString()}</span>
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
    if (m.status === 'locked') {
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

loadConfig();
loadDeals();

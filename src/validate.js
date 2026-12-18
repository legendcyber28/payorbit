const PUBLIC_KEY = /^G[A-Z2-7]{55}$/;
const TX_HASH = /^[0-9a-f]{64}$/;
const BALANCE_ID = /^[0-9a-f]{72}$/;

export const GRACE_MIN = 1;
export const GRACE_MAX = 168;

export function validateGraceHours(value) {
  const hours = Number(value);
  if (!Number.isFinite(hours) || hours < GRACE_MIN || hours > GRACE_MAX) {
    return { ok: false, error: `graceHours must be between ${GRACE_MIN} and ${GRACE_MAX}` };
  }
  return { ok: true, hours };
}

export function validateMilestones(milestones) {
  const errors = [];
  if (!Array.isArray(milestones) || milestones.length === 0) {
    errors.push('milestones must be a non-empty array');
    return errors;
  }
  if (milestones.length > 10) errors.push('at most 10 milestones per deal');

  milestones.forEach((m, i) => {
    if (typeof m?.title !== 'string' || m.title.trim().length < 3) {
      errors.push(`milestones[${i}].title must be at least 3 characters`);
    }
    const amount = Number(m?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      errors.push(`milestones[${i}].amount must be a positive number`);
    } else if (amount > 100000) {
      errors.push(`milestones[${i}].amount is above the demo cap of 100000`);
    }
    const due = new Date(m?.dueDate);
    if (Number.isNaN(due.getTime())) {
      errors.push(`milestones[${i}].dueDate must be a valid date`);
    } else if (due.getTime() < Date.now()) {
      errors.push(`milestones[${i}].dueDate must be in the future`);
    }
  });

  return errors;
}

export function validateDealInput(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['body must be an object'];

  if (typeof body.freelancer !== 'string' || !PUBLIC_KEY.test(body.freelancer)) {
    errors.push('freelancer must be a Stellar public key starting with G');
  }
  errors.push(...validateMilestones(body.milestones));
  if (body.graceHours !== undefined) {
    const grace = validateGraceHours(body.graceHours);
    if (!grace.ok) errors.push(grace.error);
  }
  return errors;
}

/**
 * A wallet-signed deal arrives already on chain: the browser built and signed it with
 * Freighter, so the server only checks the shape of what it is being told and stores it.
 */
export function validateRecordedDeal(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['body must be an object'];

  if (typeof body.client !== 'string' || !PUBLIC_KEY.test(body.client)) {
    errors.push('client must be a Stellar public key starting with G');
  }
  if (typeof body.freelancer !== 'string' || !PUBLIC_KEY.test(body.freelancer)) {
    errors.push('freelancer must be a Stellar public key starting with G');
  }
  errors.push(...validateMilestones(body.milestones));

  for (const [i, m] of (body.milestones || []).entries()) {
    if (typeof m?.lockTx !== 'string' || !TX_HASH.test(m.lockTx)) {
      errors.push(`milestones[${i}].lockTx must be a 64 character transaction hash`);
    }
    if (typeof m?.balanceId !== 'string' || !BALANCE_ID.test(m.balanceId)) {
      errors.push(`milestones[${i}].balanceId must be a claimable balance id`);
    }
  }

  if (body.graceHours !== undefined) {
    const grace = validateGraceHours(body.graceHours);
    if (!grace.ok) errors.push(grace.error);
  }
  return errors;
}

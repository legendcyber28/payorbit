export function validateDealInput(body) {
  const errors = [];
  if (!body || typeof body !== 'object') return ['body must be an object'];

  const { freelancer, milestones } = body;
  if (typeof freelancer !== 'string' || !/^G[A-Z2-7]{55}$/.test(freelancer)) {
    errors.push('freelancer must be a Stellar public key starting with G');
  }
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

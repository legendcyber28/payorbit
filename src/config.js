import 'dotenv/config';

export const config = {
  network: process.env.STELLAR_NETWORK || 'testnet',
  horizonUrl: process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org',
  clientSecret: process.env.CLIENT_SECRET || '',
  freelancerSecret: process.env.FREELANCER_SECRET || '',
  port: Number(process.env.PORT || 3000),
  // A milestone can be reclaimed by the client this long after its due date.
  reclaimGraceHours: 24,
};

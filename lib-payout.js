// FILE PATH: /lib-payout.js  (put directly in the main page of repo: pondmaster-api (server repo), no folder)
'use strict';
// AUTOMATIC Gram payout for withdrawals. When the admin taps ✅ Approve, the Gram goes from the payout wallet
// (the one whose 24 recovery words are in Render) straight to the player's wallet.
// It is OFF unless TON_PAYOUT_ENABLED=1. Without it the admin pays by hand and taps "I paid it".
//
// Render Environment Variables:
//   TON_PAYOUT_MNEMONIC        24 recovery words separated by single spaces (keep it "Secret")
//   TON_PAYOUT_ENABLED         "1" turns auto-payout on
//   TON_PAYOUT_WALLET_VERSION  "v5r1" (default, current Tonkeeper) or "v4r2"  (must match the wallet!)
//   TON_PAYOUT_MAX_TON         safety cap PER payout in Gram, default 5
//   TON_PAYOUT_DAILY_MAX_TON   safety cap for ALL auto payouts in 24h, empty/0 = off (checked in lib-admin.js)
//   TONCENTER_KEY              free key from @tonapibot (recommended, avoids "429 too busy")
//
// Safety design:
//   - "safeToRetry" errors = nothing was broadcast, the admin may tap Retry.
//   - anything that goes wrong AFTER the transfer was handed to the network is "unknown": never retried
//     automatically (double payment risk). The admin looks at the wallet and decides.
// @ton/ton is loaded only when a payout really happens, so the server also runs without it.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const enabled = () => process.env.TON_PAYOUT_ENABLED === '1' && !!process.env.TON_PAYOUT_MNEMONIC;
const maxTon = () => {
  const v = Number(process.env.TON_PAYOUT_MAX_TON);
  return Number.isFinite(v) && v > 0 ? v : 5;
};
const dailyMaxTon = () => {
  const v = Number(process.env.TON_PAYOUT_DAILY_MAX_TON);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

function fail(message, safeToRetry) {
  const e = new Error(message);
  e.safeToRetry = safeToRetry !== false;
  return e;
}

async function rpc(fn) {
  let last;
  for (let i = 0; i < 5; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      if (!/429|rate|too many/i.test(String((e && e.message) || e))) throw e;
      await sleep(1300);
    }
  }
  throw last;
}

async function loadWallet() {
  let ton, crypto;
  try {
    ton = require('@ton/ton');
    crypto = require('@ton/crypto');
  } catch (e) {
    throw fail('@ton/ton is not installed on the server (run npm install).');
  }
  const words = (process.env.TON_PAYOUT_MNEMONIC || '').trim().split(/\s+/).filter(Boolean);
  if (words.length !== 24) throw fail('TON_PAYOUT_MNEMONIC must contain exactly 24 words.');
  let keyPair;
  try {
    keyPair = await crypto.mnemonicToPrivateKey(words);
  } catch (e) {
    throw fail('TON_PAYOUT_MNEMONIC is not a valid recovery phrase.');
  }
  const version = (process.env.TON_PAYOUT_WALLET_VERSION || 'v5r1').toLowerCase();
  const contract = version === 'v4r2' ? ton.WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey }) : ton.WalletContractV5R1.create({ workchain: 0, publicKey: keyPair.publicKey });
  const client = new ton.TonClient({ endpoint: 'https://toncenter.com/api/v2/jsonRPC', apiKey: process.env.TONCENTER_KEY || undefined });
  return { ton, keyPair, contract, client, version, wallet: client.open(contract) };
}

// for the admin "💳 Payout Wallet" check
async function walletInfo() {
  const { contract, client, version } = await loadWallet();
  const bal = await rpc(() => client.getBalance(contract.address));
  return { version, address: contract.address.toString({ bounceable: false, urlSafe: true }), ton: Number(bal) / 1e9 };
}

// Sends `amountTon` Gram to `toAddress`. Resolves { confirmed, seqno, txHash }.
// confirmed=false: the network accepted the message but we did not see it yet (treat as "unknown").
async function sendTon({ toAddress, amountTon, comment }) {
  if (!enabled()) throw fail('Auto-payout is not enabled.');
  if (!Number.isFinite(amountTon) || amountTon <= 0) throw fail('Invalid payout amount.');
  if (amountTon > maxTon()) throw fail('Amount ' + amountTon + ' Gram is above the safety cap of ' + maxTon() + ' Gram (TON_PAYOUT_MAX_TON). Pay by hand or raise the cap.');

  const { ton, keyPair, contract, client, wallet } = await loadWallet();
  let dest;
  try {
    dest = ton.Address.parse(String(toAddress).trim());
  } catch (e) {
    throw fail('The player address is not a valid Gram address.');
  }
  const nano = ton.toNano(amountTon.toFixed(9));
  if (nano <= 0n) throw fail('Payout amount rounds to zero.');

  // pre-flight: nothing is sent yet, so everything here is safe to retry once fixed
  const bal = await rpc(() => client.getBalance(contract.address));
  if (bal < nano + ton.toNano('0.05')) throw fail('Payout wallet has only ' + (Number(bal) / 1e9).toFixed(3) + ' Gram, needs ' + amountTon + ' + fees. Top it up.');
  const seqno = await rpc(() => wallet.getSeqno());

  const text = String(comment || 'Pond Master withdrawal').slice(0, 100);
  const body = ton.beginCell().storeUint(0, 32).storeStringTail(text).endCell();

  // point of no return. HTTP 429 = TonCenter refused it (nothing broadcast): retrying the SAME seqno is safe.
  let sent = false;
  for (let i = 0; i < 5 && !sent; i++) {
    try {
      await wallet.sendTransfer({
        seqno,
        secretKey: keyPair.secretKey,
        sendMode: ton.SendMode.PAY_GAS_SEPARATELY + ton.SendMode.IGNORE_ERRORS,
        messages: [ton.internal({ to: dest, value: nano, bounce: false, body })],
      });
      sent = true;
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/429|too many|rate limit/i.test(msg)) {
        await sleep(1500 + i * 800);
        continue;
      }
      throw fail('Transfer was submitted but the network answer was unclear: ' + msg, false);
    }
  }
  if (!sent) throw fail('TonCenter is too busy (429) and refused the transfer. NOTHING was sent. Set TONCENTER_KEY, wait a minute, then Retry.', true);

  // wait (max ~16 s) until OUR message (matched by its unique comment) shows up as an outgoing message of the wallet
  for (let i = 0; i < 8; i++) {
    await sleep(2000);
    try {
      const txs = await rpc(() => client.getTransactions(contract.address, { limit: 8 }));
      for (const tx of txs) {
        for (const m of tx.outMessages.values()) {
          if (m.body && m.body.hash().equals(body.hash())) return { confirmed: true, seqno, txHash: tx.hash().toString('hex') };
        }
      }
    } catch (e) {
      /* keep waiting */
    }
  }
  return { confirmed: false, seqno };
}

module.exports = { enabled, maxTon, dailyMaxTon, walletInfo, sendTon };
